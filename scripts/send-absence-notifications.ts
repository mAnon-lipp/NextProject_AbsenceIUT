import { Pool } from 'pg';
import { getNextAbsenceNotification } from '../app/lib/absence-notification-schedule.ts';
import { parseSmtpSettings } from '../app/lib/smtp.ts';
import { deliverPendingAbsenceNotification } from '../app/lib/absence-notification-delivery.ts';
import { ABSENCE_NOTIFICATION_BASE_AT } from '../app/lib/absence-notification-sql.ts';

type AbsenceCandidate = {
  absenceId: string;
  deadlineBaseAt: Date;
  lastReminderSentAt: Date | null;
  nextReminderNumber: number;
  hasPendingInitial: boolean;
  hasPendingReminder: boolean;
  hasDeadlineNotification: boolean;
};

type PendingNotification = { id: string };

const LOCK_KEY_1 = 24117;
const LOCK_KEY_2 = 48127;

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

async function run(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for the notification job.');
  }

  parseSmtpSettings();
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 1,
    ssl: { rejectUnauthorized: false },
  });
  const client = await pool.connect();
  let lockAcquired = false;
  let failedDeliveries = 0;

  try {
    const lockResult = await client.query<{ acquired: boolean }>(
      'SELECT pg_try_advisory_lock($1, $2) AS acquired',
      [LOCK_KEY_1, LOCK_KEY_2],
    );

    if (!lockResult.rows[0]?.acquired) {
      console.log('Another absence notification job is already running.');
      return;
    }
    lockAcquired = true;

    const settingsResult = await client.query<{
      reminderIntervalHours: number;
    }>(
      `SELECT reminder_interval_hours AS "reminderIntervalHours"
       FROM public.absence_notification_setting
       WHERE id = 1`,
    );
    const reminderIntervalHours =
      settingsResult.rows[0]?.reminderIntervalHours;
    if (!reminderIntervalHours) {
      throw new Error('Absence notification settings are not initialized.');
    }

    await client.query(
      `UPDATE public.absence_email_notification
       SET status = 'PENDING',
           next_attempt_at = now()
       WHERE status = 'SENDING'
         AND last_attempt_at < now() - INTERVAL '30 minutes'`,
    );

    await client.query(
      `UPDATE public.absence_email_notification n
       SET status = 'CANCELLED'
       FROM public.absence a
       WHERE n.absence_id = a.id
         AND n.status = 'PENDING'
         AND (
           a.statut = 'JUSTIFIE'
           OR (
             n.notification_type = 'REMINDER'
             AND ${ABSENCE_NOTIFICATION_BASE_AT} + INTERVAL '48 hours' <= now()
           )
         )`,
    );

    const absencesResult = await client.query<AbsenceCandidate>(
      `SELECT a.id::text AS "absenceId",
              ${ABSENCE_NOTIFICATION_BASE_AT} AS "deadlineBaseAt",
              (
                SELECT MAX(n.sent_at)
                FROM public.absence_email_notification n
                WHERE n.absence_id = a.id
                  AND n.notification_type = 'REMINDER'
                  AND n.status = 'SENT'
              ) AS "lastReminderSentAt",
              (
                SELECT COALESCE(MAX(n.reminder_number), 0) + 1
                FROM public.absence_email_notification n
                WHERE n.absence_id = a.id
                  AND n.notification_type = 'REMINDER'
                  AND n.status <> 'CANCELLED'
              ) AS "nextReminderNumber",
              EXISTS (
                SELECT 1
                FROM public.absence_email_notification n
                WHERE n.absence_id = a.id
                  AND n.notification_type = 'INITIAL'
                  AND n.status IN ('PENDING', 'SENDING')
              ) AS "hasPendingInitial",
              EXISTS (
                SELECT 1
                FROM public.absence_email_notification n
                WHERE n.absence_id = a.id
                  AND n.notification_type = 'REMINDER'
                  AND n.status IN ('PENDING', 'SENDING')
              ) AS "hasPendingReminder",
              EXISTS (
                SELECT 1
                FROM public.absence_email_notification n
                WHERE n.absence_id = a.id
                  AND n.notification_type = 'DEADLINE'
                  AND n.status IN ('PENDING', 'SENDING', 'SENT')
              ) AS "hasDeadlineNotification"
       FROM public.absence a
       JOIN public.eleve e ON e.id = a.eleve_id
       WHERE a.statut IN ('ABSENT', 'RETARD')`,
    );

    for (const absence of absencesResult.rows) {
      if (absence.hasPendingInitial) continue;

      const dueNotification = getNextAbsenceNotification({
        absenceStartedAt: absence.deadlineBaseAt,
        now: new Date(),
        reminderIntervalHours,
        lastReminderSentAt: absence.lastReminderSentAt,
        nextReminderNumber: absence.nextReminderNumber,
        hasPendingReminder: absence.hasPendingReminder,
        hasDeadlineNotification: absence.hasDeadlineNotification,
      });

      if (!dueNotification) continue;

      await client.query(
        `INSERT INTO public.absence_email_notification AS existing
          (absence_id, notification_type, reminder_number, next_attempt_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (absence_id, notification_type, reminder_number)
         DO UPDATE SET status = 'PENDING',
                       attempt_count = 0,
                       next_attempt_at = now(),
                       last_attempt_at = NULL,
                       sent_at = NULL,
                       last_error_code = NULL
         WHERE existing.status = 'CANCELLED'`,
        [
          absence.absenceId,
          dueNotification.type,
          dueNotification.reminderNumber,
        ],
      );
    }

    const pendingResult = await client.query<PendingNotification>(
      `SELECT n.id::text AS id
       FROM public.absence_email_notification n
       JOIN public.absence a ON a.id = n.absence_id
       WHERE n.status = 'PENDING'
         AND n.next_attempt_at <= now()
         AND a.statut IN ('ABSENT', 'RETARD')
         AND (
           n.notification_type = 'INITIAL'
           OR (n.notification_type = 'DEADLINE'
             AND ${ABSENCE_NOTIFICATION_BASE_AT} + INTERVAL '48 hours' <= now())
           OR
           (n.notification_type = 'REMINDER'
             AND ${ABSENCE_NOTIFICATION_BASE_AT} + INTERVAL '48 hours' > now())
         )
       ORDER BY n.id
       LIMIT 500`,
    );

    for (const notification of pendingResult.rows) {
      const deliveryResult = await deliverPendingAbsenceNotification(
        client,
        notification.id,
      );
      if (deliveryResult === 'retry') failedDeliveries += 1;
    }

    console.log(
      `Absence notification job complete: ${absencesResult.rowCount} absences checked, ${pendingResult.rowCount} messages attempted, ${failedDeliveries} failures.`,
    );
    if (failedDeliveries > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (lockAcquired) {
      await client.query('SELECT pg_advisory_unlock($1, $2)', [
        LOCK_KEY_1,
        LOCK_KEY_2,
      ]);
    }
    client.release();
    await pool.end();
  }
}

run().catch((error: unknown) => {
  console.error('Absence notification job failed.', {
    errorCode: getErrorCode(error),
  });
  process.exitCode = 1;
});
