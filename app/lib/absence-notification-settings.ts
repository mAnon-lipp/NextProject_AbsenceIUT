import 'server-only';

import { queryRows } from './db';

export async function fetchAbsenceNotificationSettings(): Promise<{
  reminderIntervalHours: number;
}> {
  const rows = await queryRows<{ reminderIntervalHours: number }>(
    `SELECT reminder_interval_hours AS "reminderIntervalHours"
     FROM public.absence_notification_setting
     WHERE id = 1`,
  );

  if (!rows[0]) {
    throw new Error('Absence notification settings are not initialized.');
  }

  return rows[0];
}
