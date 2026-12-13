'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth, signIn, signOut } from '@/auth';
import { AuthError } from 'next-auth';
import type { PoolClient } from 'pg';
import { db } from './db';
import { requireAdmin } from './admin-auth';
import {
  fetchCurrentClasses,
  fetchTomorrowCoursesForStudent,
} from './attendance-data';
import { issueMagicLink } from './magic-link';
import { sendMagicLinkEmail } from './magic-link-email';
import {
  createCourseOccurrenceSelectionId,
  createCourseSelectionId,
  fetchCourseOccurrencesForDate,
} from './schedule';
import { parseStudentEmail } from './student-identity';
import { isEarlyPredeclarationConfirmationEnabled } from './predeclaration-confirmation-mode';
import { deliverPendingAbsenceNotification } from './absence-notification-delivery';

const CreateAbsenceSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  courseOccurrenceId: z.string().regex(/^[a-f0-9]{64}$/),
  status: z.enum(['ABSENT', 'RETARD', 'JUSTIFIE']),
  motif: z.string().max(255).nullable(),
});

const OptionalAdminNoteSchema = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? null : value,
  z.string().trim().max(1000).nullable(),
);

const CreateAdminAbsenceBaseSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  status: z.enum(['ABSENT', 'RETARD', 'JUSTIFIE']),
  note: OptionalAdminNoteSchema,
});

const CreateAdminAbsenceIcsSchema = CreateAdminAbsenceBaseSchema.extend({
  courseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  courseOccurrenceId: z.string().regex(/^[a-f0-9]{64}$/),
});

const UpdateAdminAbsenceStatusSchema = z.object({
  absenceId: z.string().regex(/^[1-9]\d{0,9}$/),
  status: z.enum(['ABSENT', 'RETARD', 'JUSTIFIE']),
  note: OptionalAdminNoteSchema,
});

const DeleteAdminAbsenceSchema = z.object({
  absenceId: z.string().regex(/^[1-9]\d{0,9}$/),
});

const UpdateAbsenceReminderIntervalSchema = z.object({
  reminderIntervalHours: z.coerce.number().int().min(1).max(47),
});

const CreatePredeclarationsSchema = z.object({
  courseSelectionIds: z
    .array(z.string().regex(/^[a-f0-9]{64}$/))
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length),
  motif: z.string().trim().min(1).max(255),
});

const ConfirmPredeclarationSchema = z.object({
  predeclarationId: z.string().regex(/^[1-9]\d{0,19}$/),
});

async function requireTeacherEmail(): Promise<string> {
  const session = await auth();
  const parsedEmail = z.string().email().safeParse(session?.user?.email);

  if (!parsedEmail.success || session?.user?.role !== 'teacher') {
    throw new Error('Unauthorized');
  }

  return parsedEmail.data;
}

async function queueInitialAbsenceNotification(
  client: PoolClient,
  absenceId: string,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO public.absence_email_notification
      (absence_id, notification_type, reminder_number, next_attempt_at)
     VALUES ($1, 'INITIAL', 0, now())
     RETURNING id::text AS id`,
    [absenceId],
  );
  const notificationId = result.rows[0]?.id;

  if (!notificationId) {
    throw new Error('The initial absence notification was not queued.');
  }

  return notificationId;
}

async function tryDeliverInitialAbsenceNotification(
  notificationId: string,
): Promise<boolean> {
  const client = await db.connect();

  try {
    return (
      (await deliverPendingAbsenceNotification(client, notificationId)) ===
      'retry'
    );
  } catch (error) {
    const code =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
        ? error.code
        : 'UNKNOWN';
    console.error('Failed to process the initial absence notification.', {
      notificationId,
      code,
    });
    return true;
  } finally {
    client.release();
  }
}

export async function createAbsence(formData: FormData): Promise<void> {
  const teacherEmail = await requireTeacherEmail();

  const values = CreateAbsenceSchema.parse({
    studentId: formData.get('studentId'),
    courseOccurrenceId: formData.get('courseOccurrenceId'),
    status: formData.get('status'),
    motif: formData.get('motif') || null,
  });

  const currentClasses = await fetchCurrentClasses(teacherEmail);
  if (currentClasses.length === 0) {
    throw new Error('The teacher has no current course.');
  }

  const selectedClass = currentClasses.find(
    (currentClass) =>
      createCourseOccurrenceSelectionId(currentClass) ===
      values.courseOccurrenceId,
  );

  if (!selectedClass) {
    throw new Error('The selected course is not currently available.');
  }

  const studentIsInSelectedClass = await db.query(
    `SELECT 1
     FROM public.eleve e
     JOIN public.groupe g ON g.id = e.groupe_id
     WHERE e.id = $1 AND g.groupe = $2`,
    [values.studentId, selectedClass.groupName],
  );

  if (studentIsInSelectedClass.rows.length === 0) {
    throw new Error("The selected student is not in the teacher's current class.");
  }

  const client = await db.connect();
  let transactionStarted = false;
  let initialNotificationId: string | undefined;

  try {
    await client.query('BEGIN');
    transactionStarted = true;
    const absenceResult = await client.query<{ id: string }>(
      `INSERT INTO public.absence
        (eleve_id, statut, motif, course_key, course_title, groupe, starts_at, ends_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id::text AS id`,
      [
        values.studentId,
        values.status,
        values.motif,
        selectedClass.courseKey,
        selectedClass.title,
        selectedClass.groupName,
        selectedClass.startsAt,
        selectedClass.endsAt,
      ],
    );
    const absenceId = absenceResult.rows[0]?.id;
    if (!absenceId) {
      throw new Error('The absence was not created.');
    }

    if (values.status !== 'JUSTIFIE') {
      initialNotificationId = await queueInitialAbsenceNotification(
        client,
        absenceId,
      );
    }

    await client.query('COMMIT');
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new Error('Database Error: Failed to rollback absence creation.', {
          cause: rollbackError,
        });
      }
    }
    console.error('Database Error:', error);
    throw new Error('Database Error: Failed to create absence.', {
      cause: error,
    });
  } finally {
    client.release();
  }

  const initialEmailPending = initialNotificationId
    ? await tryDeliverInitialAbsenceNotification(initialNotificationId)
    : false;
  revalidatePath('/saisie-absences');
  revalidatePath('/admin');
  redirect(
    `/saisie-absences${initialEmailPending ? '?email=pending' : ''}`,
  );
}

export async function createAdminAbsence(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsedValues = CreateAdminAbsenceIcsSchema.safeParse({
    studentId: formData.get('studentId'),
    status: formData.get('status'),
    note: formData.get('note'),
    courseDate: formData.get('courseDate'),
    courseOccurrenceId: formData.get('courseOccurrenceId'),
  });

  if (!parsedValues.success) {
    redirect('/admin/absences/new?error=invalid');
  }

  const courses = await fetchCourseOccurrencesForDate(
    parsedValues.data.courseDate,
  );
  const course = courses.find(
    (candidate) =>
      createCourseOccurrenceSelectionId(candidate) ===
      parsedValues.data.courseOccurrenceId,
  );

  if (!course) {
    redirect(
      `/admin/absences/new?step=courses&courseDate=${encodeURIComponent(parsedValues.data.courseDate)}&error=course-unavailable`,
    );
  }
  if (
    !(await isStudentInGroup(parsedValues.data.studentId, course.groupName))
  ) {
    redirect(
      `/admin/absences/new?step=students&courseDate=${encodeURIComponent(parsedValues.data.courseDate)}&courseOccurrenceId=${parsedValues.data.courseOccurrenceId}&studentId=${parsedValues.data.studentId}&error=student-group`,
    );
  }

  const insertionResult = await insertAdminAbsence({
    adminId: admin.id,
    studentId: parsedValues.data.studentId,
    status: parsedValues.data.status,
    note: parsedValues.data.note,
    course: {
      courseKey: course.courseKey,
      courseTitle: course.title,
      groupName: course.groupName,
      startsAt: course.startsAt,
      endsAt: course.endsAt,
    },
  });

  if (insertionResult === 'duplicate') {
    redirect(
      `/admin/absences/new?step=students&courseDate=${encodeURIComponent(parsedValues.data.courseDate)}&courseOccurrenceId=${parsedValues.data.courseOccurrenceId}&studentId=${parsedValues.data.studentId}&error=duplicate`,
    );
  }

  revalidatePath('/admin');
  redirect('/admin?created=1');
}

async function isStudentInGroup(
  studentId: number,
  groupName: string,
): Promise<boolean> {
  const result = await db.query(
    `SELECT 1
     FROM public.eleve e
     JOIN public.groupe g ON g.id = e.groupe_id
     WHERE e.id = $1 AND g.groupe = $2`,
    [studentId, groupName],
  );

  return result.rows.length === 1;
}

type AdminAbsenceCourse = {
  courseKey: string | null;
  courseTitle: string;
  groupName: string;
  startsAt: Date | string;
  endsAt: Date | string;
};

async function insertAdminAbsence(input: {
  adminId: string;
  studentId: number;
  status: 'ABSENT' | 'RETARD' | 'JUSTIFIE';
  note: string | null;
  course: AdminAbsenceCourse;
}): Promise<'created' | 'duplicate'> {
  const client = await db.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const studentResult = await client.query(
      `SELECT 1
       FROM public.eleve e
       JOIN public.groupe g ON g.id = e.groupe_id
       WHERE e.id = $1 AND g.groupe = $2
       FOR UPDATE OF e`,
      [input.studentId, input.course.groupName],
    );

    if (studentResult.rows.length === 0) {
      throw new Error('The selected student is not in the selected group.');
    }

    const existingAbsenceResult = await client.query(
      `SELECT 1
       FROM public.absence
       WHERE eleve_id = $1
         AND course_key IS NOT DISTINCT FROM $2
         AND groupe = $3
         AND starts_at = $4::timestamptz
         AND ends_at = $5::timestamptz
       LIMIT 1`,
      [
        input.studentId,
        input.course.courseKey,
        input.course.groupName,
        input.course.startsAt,
        input.course.endsAt,
      ],
    );

    if (existingAbsenceResult.rows.length > 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return 'duplicate';
    }

    const absenceResult = await client.query<{ id: string }>(
      `INSERT INTO public.absence
        (eleve_id, statut, motif, course_key, course_title, groupe, starts_at, ends_at)
       VALUES ($1, $2, NULL, $3, $4, $5, $6::timestamptz, $7::timestamptz)
       RETURNING id::text AS id`,
      [
        input.studentId,
        input.status,
        input.course.courseKey,
        input.course.courseTitle,
        input.course.groupName,
        input.course.startsAt,
        input.course.endsAt,
      ],
    );
    const absenceId = absenceResult.rows[0]?.id;

    if (!absenceId) {
      throw new Error('The admin absence was not created.');
    }

    await client.query(
      `INSERT INTO public.absence_admin_action
        (absence_id, actor_prof_id, action_type, previous_status, new_status, note)
       VALUES ($1, $2, 'CREATED', NULL, $3, $4)`,
      [absenceId, input.adminId, input.status, input.note],
    );

    await client.query('COMMIT');
    transactionStarted = false;
    return 'created';
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new Error('Database Error: Failed to rollback admin absence.', {
          cause: rollbackError,
        });
      }
    }
    throw new Error('Database Error: Failed to create admin absence.', {
      cause: error,
    });
  } finally {
    client.release();
  }
}

export async function updateAdminAbsenceStatus(
  formData: FormData,
): Promise<void> {
  const admin = await requireAdmin();
  const values = UpdateAdminAbsenceStatusSchema.parse({
    absenceId: formData.get('absenceId'),
    status: formData.get('status'),
    note: formData.get('note'),
  });
  const client = await db.connect();
  let transactionStarted = false;
  let outcome: 'updated' | 'unchanged' | 'not-found' = 'updated';

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const currentResult = await client.query<{ status: string }>(
      `SELECT statut AS status
       FROM public.absence
       WHERE id = $1
       FOR UPDATE`,
      [values.absenceId],
    );
    const current = currentResult.rows[0];

    if (!current) {
      outcome = 'not-found';
    } else if (current.status === values.status) {
      outcome = 'unchanged';
    } else {
      await client.query(
        'UPDATE public.absence SET statut = $1 WHERE id = $2',
        [values.status, values.absenceId],
      );
      await client.query(
        `INSERT INTO public.absence_admin_action
          (absence_id, actor_prof_id, action_type, previous_status, new_status, note)
         VALUES ($1, $2, 'STATUS_CHANGED', $3, $4, $5)`,
        [
          values.absenceId,
          admin.id,
          current.status,
          values.status,
          values.note,
        ],
      );

      await client.query('COMMIT');
      transactionStarted = false;
    }

    if (transactionStarted) {
      await client.query('ROLLBACK');
      transactionStarted = false;
    }
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new Error('Database Error: Failed to rollback status update.', {
          cause: rollbackError,
        });
      }
    }
    throw new Error('Database Error: Failed to update absence status.', {
      cause: error,
    });
  } finally {
    client.release();
  }

  if (outcome === 'not-found') {
    redirect('/admin?error=absence-not-found');
  }
  if (outcome === 'unchanged') {
    redirect('/admin?error=status-unchanged');
  }

  revalidatePath('/admin');
  redirect('/admin?updated=1');
}

export async function deleteAdminAbsence(
  formData: FormData,
): Promise<void> {
  await requireAdmin();
  const values = DeleteAdminAbsenceSchema.parse({
    absenceId: formData.get('absenceId'),
  });

  const result = await db.query(
    'DELETE FROM public.absence WHERE id = $1',
    [values.absenceId],
  );
  if (result.rowCount !== 1) {
    throw new Error('The absence no longer exists.');
  }

  revalidatePath('/admin');
  redirect('/admin?deleted=1');
}

function getDatabaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }

  return undefined;
}

export async function createPredeclarations(formData: FormData): Promise<void> {
  const session = await auth();
  const studentEmail = parseStudentEmail(session?.user?.email);

  if (session?.user?.role !== 'student' || !studentEmail) {
    throw new Error('Unauthorized');
  }

  const parsedValues = CreatePredeclarationsSchema.safeParse({
    courseSelectionIds: formData.getAll('courseSelectionIds'),
    motif: formData.get('motif'),
  });

  if (!parsedValues.success) {
    redirect('/predeclaration?error=invalid-selection');
  }

  const result = await fetchTomorrowCoursesForStudent(studentEmail);

  if (result.status === 'before-access-time') {
    redirect('/predeclaration?error=before-access-time');
  }
  if (result.status !== 'available') {
    redirect('/predeclaration?error=courses-unavailable');
  }

  const coursesBySelectionId = new Map(
    result.courses.map((course) => [
      createCourseSelectionId(course.courseKey),
      course,
    ]),
  );
  const selectedCourses = parsedValues.data.courseSelectionIds.map(
    (selectionId) => coursesBySelectionId.get(selectionId),
  );

  if (selectedCourses.some((course) => !course)) {
    redirect('/predeclaration?error=invalid-selection');
  }

  const client = await db.connect();
  let transactionStarted = false;
  let alreadyDeclared = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    for (const course of selectedCourses) {
      if (!course) {
        throw new Error('The selected course is no longer available.');
      }

      await client.query(
        `INSERT INTO public.predeclaration_absence
          (eleve_id, course_key, course_title, groupe, starts_at, ends_at, motif)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          Number(result.student.id),
          course.courseKey,
          course.title,
          course.groupName,
          course.startsAt,
          course.endsAt,
          parsedValues.data.motif,
        ],
      );
    }

    await client.query('COMMIT');
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new Error('Database Error: Failed to rollback pre-declarations.', {
          cause: rollbackError,
        });
      }
    }

    if (getDatabaseErrorCode(error) === '23505') {
      alreadyDeclared = true;
    } else {
      throw new Error('Database Error: Failed to create pre-declarations.', {
        cause: error,
      });
    }
  } finally {
    client.release();
  }

  if (alreadyDeclared) {
    redirect('/predeclaration?error=already-declared');
  }

  revalidatePath('/predeclaration');
  redirect('/predeclaration?declared=1');
}

export async function confirmPredeclaration(formData: FormData): Promise<void> {
  const teacherEmail = await requireTeacherEmail();
  const parsedValues = ConfirmPredeclarationSchema.safeParse({
    predeclarationId: formData.get('predeclarationId'),
  });

  if (!parsedValues.success) {
    redirect('/saisie-absences?error=invalid-predeclaration');
  }

  const currentClasses = await fetchCurrentClasses(teacherEmail, {
    includeUpcoming: isEarlyPredeclarationConfirmationEnabled(),
  });

  if (currentClasses.length === 0) {
    redirect('/saisie-absences?error=no-current-course');
  }

  const client = await db.connect();
  let transactionStarted = false;
  let initialNotificationId: string | undefined;
  let outcome: 'confirmed' | 'not-pending' | 'not-current-course' =
    'confirmed';

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const pendingResult = await client.query<{
      studentId: string;
      courseKey: string;
      courseTitle: string;
      groupName: string;
      startsAt: Date;
      endsAt: Date;
      motif: string;
    }>(
      `SELECT p.eleve_id::text AS "studentId",
              p.course_key AS "courseKey",
              p.course_title AS "courseTitle",
              p.groupe AS "groupName",
              p.starts_at AS "startsAt",
              p.ends_at AS "endsAt",
              p.motif
       FROM public.predeclaration_absence p
       JOIN public.eleve e ON e.id = p.eleve_id
       JOIN public.groupe g
         ON g.id = e.groupe_id AND g.groupe = p.groupe
       WHERE p.id::text = $1 AND p.statut = 'A_CONFIRMER'
       FOR UPDATE OF p`,
      [parsedValues.data.predeclarationId],
    );
    const pending = pendingResult.rows[0];

    if (!pending) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      outcome = 'not-pending';
    } else if (
      !currentClasses.some(
        (currentClass) =>
          currentClass.courseKey === pending.courseKey &&
          currentClass.groupName === pending.groupName,
      )
    ) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      outcome = 'not-current-course';
    } else {
      const absenceResult = await client.query<{ id: string }>(
        `INSERT INTO public.absence
          (eleve_id, statut, motif, course_key, course_title, groupe, starts_at, ends_at)
         VALUES ($1, 'ABSENT', $2, $3, $4, $5, $6, $7)
         RETURNING id::text AS id`,
        [
          pending.studentId,
          pending.motif,
          pending.courseKey,
          pending.courseTitle,
          pending.groupName,
          pending.startsAt,
          pending.endsAt,
        ],
      );
      const absenceId = absenceResult.rows[0]?.id;

      if (!absenceId) {
        throw new Error('The confirmed absence was not created.');
      }

      const updateResult = await client.query(
        `UPDATE public.predeclaration_absence
         SET statut = 'CONFIRMEE', absence_id = $2
         WHERE id::text = $1 AND statut = 'A_CONFIRMER'`,
        [parsedValues.data.predeclarationId, absenceId],
      );

      if (updateResult.rowCount !== 1) {
        throw new Error('The pre-declaration could not be marked confirmed.');
      }

      initialNotificationId = await queueInitialAbsenceNotification(
        client,
        absenceId,
      );

      await client.query('COMMIT');
      transactionStarted = false;
    }
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new Error('Database Error: Failed to rollback confirmation.', {
          cause: rollbackError,
        });
      }
    }

    throw new Error('Database Error: Failed to confirm pre-declaration.', {
      cause: error,
    });
  } finally {
    client.release();
  }

  if (outcome === 'not-pending') {
    redirect('/saisie-absences?error=predeclaration-not-pending');
  }
  if (outcome === 'not-current-course') {
    redirect('/saisie-absences?error=predeclaration-not-current');
  }

  let initialEmailPending = false;
  if (initialNotificationId) {
    initialEmailPending =
      await tryDeliverInitialAbsenceNotification(initialNotificationId);
  }

  revalidatePath('/saisie-absences');
  revalidatePath('/admin');
  redirect(
    `/saisie-absences?confirmed=1${initialEmailPending ? '&email=pending' : ''}`,
  );
}

export async function requestMagicLink(formData: FormData): Promise<void> {
  const parsedEmail = z
    .string()
    .trim()
    .email()
    .safeParse(formData.get('email'));

  if (!parsedEmail.success) {
    redirect('/login?error=email');
  }

  const magicLink = await issueMagicLink(parsedEmail.data);

  if (magicLink) {
    try {
      await sendMagicLinkEmail(magicLink.email, magicLink.token);
    } catch (error) {
      const code =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : 'UNKNOWN';

      console.error('Failed to send magic-link email.', {
        code,
        name: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }

  redirect('/login?sent=1');
}

export async function completeMagicLink(formData: FormData): Promise<void> {
  const parsedToken = z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .safeParse(formData.get('token'));

  if (!parsedToken.success) {
    redirect('/login?error=link');
  }

  try {
    await signIn('credentials', {
      token: parsedToken.data,
      redirectTo: '/',
    });
  } catch (error) {
    if (error instanceof AuthError && error.type === 'CredentialsSignin') {
      redirect('/login?error=link');
    }
    throw error;
  }
}

export async function authenticateStudent(formData: FormData): Promise<void> {
  const email = parseStudentEmail(formData.get('email'));

  if (!email) {
    redirect('/connexion-etudiant?error=credentials');
  }

  try {
    await signIn('student-credentials', {
      email,
      redirectTo: '/predeclaration',
    });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect(
        error.type === 'CredentialsSignin'
          ? '/connexion-etudiant?error=credentials'
          : '/connexion-etudiant?error=auth',
      );
    }
    throw error;
  }
}

export async function logout(): Promise<void> {
  const session = await auth();
  if (!session?.user) {
    throw new Error('Unauthorized');
  }

  await signOut({
    redirectTo:
      session.user.role === 'student' ? '/connexion-etudiant' : '/login',
  });
}

export async function updateAbsenceReminderInterval(
  formData: FormData,
): Promise<void> {
  const admin = await requireAdmin();
  const parsedValues = UpdateAbsenceReminderIntervalSchema.safeParse({
    reminderIntervalHours: formData.get('reminderIntervalHours'),
  });

  if (!parsedValues.success) {
    redirect('/admin/notifications?error=invalid-interval');
  }

  const result = await db.query(
    `UPDATE public.absence_notification_setting
     SET reminder_interval_hours = $1,
         updated_at = now(),
         updated_by_prof_id = $2
     WHERE id = 1`,
    [parsedValues.data.reminderIntervalHours, admin.id],
  );

  if (result.rowCount !== 1) {
    throw new Error('Absence notification settings are not initialized.');
  }

  revalidatePath('/admin/notifications');
  redirect('/admin/notifications?updated=1');
}
