import assert from 'node:assert/strict';
import test from 'node:test';
import { getNextAbsenceNotification } from './absence-notification-schedule.ts';

const start = new Date('2026-12-10T08:00:00.000Z');

function scheduleAt(
  hoursAfterStart: number,
  overrides: Partial<Parameters<typeof getNextAbsenceNotification>[0]> = {},
) {
  return getNextAbsenceNotification({
    absenceStartedAt: start,
    now: new Date(start.getTime() + hoursAfterStart * 60 * 60 * 1000),
    reminderIntervalHours: 12,
    lastReminderSentAt: null,
    nextReminderNumber: 1,
    hasPendingReminder: false,
    hasDeadlineNotification: false,
    ...overrides,
  });
}

test('does not send a reminder before the configured interval', () => {
  assert.equal(scheduleAt(11), null);
});

test('sends reminders at each interval strictly before the deadline', () => {
  assert.deepEqual(scheduleAt(12), {
    type: 'REMINDER',
    reminderNumber: 1,
    scheduledAt: new Date(start.getTime() + 12 * 60 * 60 * 1000),
  });
  assert.equal(scheduleAt(12, { hasPendingReminder: true }), null);
});

test('uses the last sent reminder to calculate the next interval', () => {
  const lastReminderSentAt = new Date(
    start.getTime() + 12 * 60 * 60 * 1000,
  );
  const result = scheduleAt(24, {
    lastReminderSentAt,
    nextReminderNumber: 2,
  });

  assert.equal(result?.type, 'REMINDER');
  assert.equal(
    result?.scheduledAt.getTime(),
    start.getTime() + 24 * 60 * 60 * 1000,
  );
});

test('sends one deadline notice at 48 hours instead of a reminder', () => {
  assert.deepEqual(scheduleAt(48), {
    type: 'DEADLINE',
    reminderNumber: 0,
    scheduledAt: new Date(start.getTime() + 48 * 60 * 60 * 1000),
  });
  assert.equal(scheduleAt(49, { hasDeadlineNotification: true }), null);
});

test('does not schedule a reminder that would fall at or after the deadline', () => {
  const lastReminderSentAt = new Date(
    start.getTime() + 24 * 60 * 60 * 1000,
  );
  assert.equal(
    scheduleAt(47, {
      reminderIntervalHours: 24,
      lastReminderSentAt,
      nextReminderNumber: 2,
    }),
    null,
  );
});
