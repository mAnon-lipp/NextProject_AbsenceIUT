'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth, signIn, signOut } from '@/auth';
import { AuthError } from 'next-auth';
import { db } from './db';
import {
  fetchCurrentClasses,
  fetchTomorrowCoursesForStudent,
} from './attendance-data';
import { issueMagicLink } from './magic-link';
import { sendMagicLinkEmail } from './magic-link-email';
import { createCourseSelectionId } from './schedule';
import { parseStudentEmail } from './student-identity';

const CreateAbsenceSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  status: z.enum(['ABSENT', 'RETARD', 'JUSTIFIE']),
  motif: z.string().max(255).nullable(),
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

export async function createAbsence(formData: FormData): Promise<void> {
  const teacherEmail = await requireTeacherEmail();

  const values = CreateAbsenceSchema.parse({
    studentId: formData.get('studentId'),
    status: formData.get('status'),
    motif: formData.get('motif') || null,
  });

  const currentClasses = await fetchCurrentClasses(teacherEmail);
  if (currentClasses.length === 0) {
    throw new Error('The teacher has no current course.');
  }

  const studentIsInCurrentClass = await Promise.all(
    currentClasses.map(async (currentClass) => {
      const students = await db.query(
        `SELECT 1
         FROM eleve e
         JOIN groupe g ON g.id = e.groupe_id
         WHERE e.id = $1 AND g.groupe = $2`,
        [values.studentId, currentClass.groupName],
      );
      return students.rows.length > 0;
    }),
  );

  if (!studentIsInCurrentClass.some(Boolean)) {
    throw new Error("The selected student is not in the teacher's current class.");
  }

  try {
    await db.query(
      'INSERT INTO absence (eleve_id, statut, motif) VALUES ($1, $2, $3)',
      [values.studentId, values.status, values.motif],
    );
  } catch (error) {
    console.error('Database Error:', error);
    throw new Error('Database Error: Failed to create absence.', { cause: error });
  }

  revalidatePath('/saisie-absences');
  redirect('/saisie-absences');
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

  const currentClasses = await fetchCurrentClasses(teacherEmail);

  if (currentClasses.length === 0) {
    redirect('/saisie-absences?error=no-current-course');
  }

  const client = await db.connect();
  let transactionStarted = false;
  let outcome: 'confirmed' | 'not-pending' | 'not-current-course' =
    'confirmed';

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const pendingResult = await client.query<{
      studentId: string;
      courseKey: string;
      groupName: string;
      motif: string;
    }>(
      `SELECT p.eleve_id::text AS "studentId",
              p.course_key AS "courseKey",
              p.groupe AS "groupName",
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
        `INSERT INTO public.absence (eleve_id, statut, motif)
         VALUES ($1, 'ABSENT', $2)
         RETURNING id::text AS id`,
        [pending.studentId, pending.motif],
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

  revalidatePath('/saisie-absences');
  redirect('/saisie-absences?confirmed=1');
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
      redirectTo: '/saisie-absences',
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
