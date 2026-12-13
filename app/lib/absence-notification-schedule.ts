const JUSTIFICATION_WINDOW_HOURS = 48;
const MILLISECONDS_PER_HOUR = 60 * 60 * 1000;

export type DueAbsenceNotification =
  | { type: 'REMINDER'; reminderNumber: number; scheduledAt: Date }
  | { type: 'DEADLINE'; reminderNumber: 0; scheduledAt: Date };

export function getNextAbsenceNotification(input: {
  absenceStartedAt: Date;
  now: Date;
  reminderIntervalHours: number;
  lastReminderSentAt: Date | null;
  nextReminderNumber: number;
  hasPendingReminder: boolean;
  hasDeadlineNotification: boolean;
}): DueAbsenceNotification | null {
  const {
    absenceStartedAt,
    now,
    reminderIntervalHours,
    lastReminderSentAt,
    nextReminderNumber,
    hasPendingReminder,
    hasDeadlineNotification,
  } = input;

  if (
    !Number.isInteger(reminderIntervalHours) ||
    reminderIntervalHours < 1 ||
    reminderIntervalHours >= JUSTIFICATION_WINDOW_HOURS ||
    !Number.isInteger(nextReminderNumber) ||
    nextReminderNumber < 1 ||
    !Number.isFinite(absenceStartedAt.getTime()) ||
    !Number.isFinite(now.getTime()) ||
    (lastReminderSentAt !== null &&
      !Number.isFinite(lastReminderSentAt.getTime()))
  ) {
    throw new Error('Invalid absence notification schedule input.');
  }

  const deadlineAt = new Date(
    absenceStartedAt.getTime() +
      JUSTIFICATION_WINDOW_HOURS * MILLISECONDS_PER_HOUR,
  );

  if (now >= deadlineAt) {
    return hasDeadlineNotification
      ? null
      : { type: 'DEADLINE', reminderNumber: 0, scheduledAt: deadlineAt };
  }

  if (hasPendingReminder) {
    return null;
  }

  const reminderAt = new Date(
    (lastReminderSentAt ?? absenceStartedAt).getTime() +
      reminderIntervalHours * MILLISECONDS_PER_HOUR,
  );

  if (reminderAt >= deadlineAt || now < reminderAt) {
    return null;
  }

  return {
    type: 'REMINDER',
    reminderNumber: nextReminderNumber,
    scheduledAt: reminderAt,
  };
}
