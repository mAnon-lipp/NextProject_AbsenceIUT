import assert from 'node:assert/strict';
import test from 'node:test';
import { createAbsenceNotificationEmailContent } from './absence-notification-email.ts';

test('initial absence email announces the 48-hour justification deadline', () => {
  const content = createAbsenceNotificationEmailContent({
    studentName: 'Suzanne Kamara',
    courseTitle: 'SAE test',
    deadlineAt: new Date('2026-12-15T11:00:00.000Z'),
    type: 'INITIAL',
  });

  assert.match(content.subject, /48 heures/);
  assert.match(content.text, /vient d’être enregistrée/);
  assert.match(content.text, /Vous avez 48 heures/);
  assert.match(content.html, /Absence enregistrée/);
  assert.match(content.html, /Bonjour Suzanne Kamara/);
  assert.match(content.html, /jusqu’au 15 décembre 2026 à 12:00/);
});

test('reminder email explains the deadline and how to proceed', () => {
  const content = createAbsenceNotificationEmailContent({
    studentName: 'Suzanne Kamara',
    courseTitle: null,
    deadlineAt: new Date('2026-12-15T11:00:00.000Z'),
    type: 'REMINDER',
  });

  assert.match(content.subject, /Rappel/);
  assert.match(content.text, /Le délai de 48 heures expire/);
  assert.match(content.html, /Si vous avez déjà transmis un justificatif/);
});

test('deadline email states that the absence is no longer justifiable', () => {
  const content = createAbsenceNotificationEmailContent({
    studentName: 'Suzanne Kamara',
    courseTitle: 'SAE test',
    deadlineAt: new Date('2026-12-15T11:00:00.000Z'),
    type: 'DEADLINE',
  });

  assert.match(content.subject, /Délai dépassé/);
  assert.match(content.text, /n’est désormais plus justifiable/);
  assert.match(content.html, /Délai de justification expiré/);
});

test('absence email HTML escapes names and course titles', () => {
  const content = createAbsenceNotificationEmailContent({
    studentName: '<Suzanne & Kamara>',
    courseTitle: '<SAE>',
    deadlineAt: new Date('2026-12-15T11:00:00.000Z'),
    type: 'INITIAL',
  });

  assert.match(content.html, /&lt;Suzanne &amp; Kamara&gt;/);
  assert.match(content.html, /&lt;SAE&gt;/);
  assert.doesNotMatch(content.html, /<SAE>/);
});
