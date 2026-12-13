import type { PoolClient } from 'pg';
import { getStudentEmailAddress } from './student-email-address.ts';
import { sendAbsenceNotificationEmail } from './absence-notification-email.ts';
import { ABSENCE_NOTIFICATION_BASE_AT } from './absence-notification-sql.ts';

type NotificationClient = Pick<PoolClient, 'query'>;

type NotificationDetails = {
  notificationType: 'INITIAL' | 'REMINDER' | 'DEADLINE';
  absenceStatus: string;
  studentId: string;
  studentName: string;
  courseTitle: string | null;
  deadlineBaseAt: Date;
};

const JUSTIFICATION_WINDOW_HOURS = 48;

function getErrorCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code.slice(0, 100);
  }

  return error instanceof Error ? error.name : 'UNKNOWN';
}

function retryDelayMilliseconds(attemptCount: number): number {
  if (attemptCount <= 1) return 15 * 60 * 1000;
  if (attemptCount === 2) return 60 * 60 * 1000;
  return 6 * 60 * 60 * 1000;
}

export async function deliverPendingAbsenceNotification(
  client: NotificationClient,
  notificationId: string,
): Promise<'sent' | 'skipped' | 'retry'> {
  const claimResult = await client.query<{ attemptCount: number }>(
    `UPDATE public.absence_email_notification
     SET status = 'SENDING',
         attempt_count = attempt_count + 1,
         last_attempt_at = now()
     WHERE id = $1 AND status = 'PENDING'
     RETURNING attempt_count AS "attemptCount"`,
    [notificationId],
  );

  if (claimResult.rowCount !== 1) {
    return 'skipped';
  }

  try {
    const detailsResult = await client.query<NotificationDetails>(
      `SELECT n.notification_type AS "notificationType",
              a.statut AS "absenceStatus",
              a.eleve_id::text AS "studentId",
              e.nom_prenom AS "studentName",
              a.course_title AS "courseTitle",
              ${ABSENCE_NOTIFICATION_BASE_AT} AS "deadlineBaseAt"
       FROM public.absence_email_notification n
       JOIN public.absence a ON a.id = n.absence_id
       JOIN public.eleve e ON e.id = a.eleve_id
       WHERE n.id = $1`,
      [notificationId],
    );
    const details = detailsResult.rows[0];

    if (!details) {
      throw new Error('The claimed absence notification no longer exists.');
    }

    if (details.absenceStatus === 'JUSTIFIE') {
      await client.query(
        `UPDATE public.absence_email_notification
         SET status = 'CANCELLED'
         WHERE id = $1 AND status = 'SENDING'`,
        [notificationId],
      );
      return 'skipped';
    }

    const email = getStudentEmailAddress(details.studentName);
    const studentsResult = await client.query<{
      id: string;
      name: string;
    }>('SELECT id::text AS id, nom_prenom AS name FROM public.eleve');
    const matchingStudents = email
      ? studentsResult.rows.filter(
          (student) => getStudentEmailAddress(student.name) === email,
        )
      : [];

    if (
      !email ||
      matchingStudents.length !== 1 ||
      matchingStudents[0].id !== details.studentId
    ) {
      throw Object.assign(
        new Error('Student email address is missing or ambiguous.'),
        { code: 'STUDENT_EMAIL_UNRESOLVABLE' },
      );
    }

    const deadlineAt = new Date(
      details.deadlineBaseAt.getTime() +
        JUSTIFICATION_WINDOW_HOURS * 60 * 60 * 1000,
    );
    await sendAbsenceNotificationEmail({
      recipient: email,
      studentName: details.studentName,
      courseTitle: details.courseTitle,
      deadlineAt,
      type: details.notificationType,
    });

    const sentResult = await client.query(
      `UPDATE public.absence_email_notification
       SET status = 'SENT',
           sent_at = now(),
           last_error_code = NULL
       WHERE id = $1 AND status = 'SENDING'`,
      [notificationId],
    );

    if (sentResult.rowCount !== 1) {
      throw new Error('The delivered absence notification could not be recorded.');
    }

    return 'sent';
  } catch (error) {
    const errorCode = getErrorCode(error);
    const nextAttemptAt = new Date(
      Date.now() +
        retryDelayMilliseconds(claimResult.rows[0].attemptCount),
    );
    await client.query(
      `UPDATE public.absence_email_notification
       SET status = 'PENDING',
           next_attempt_at = $2,
           last_error_code = $3
       WHERE id = $1 AND status = 'SENDING'`,
      [notificationId, nextAttemptAt, errorCode],
    );
    console.error('Absence notification delivery failed.', {
      notificationId,
      errorCode,
    });
    return 'retry';
  }
}
