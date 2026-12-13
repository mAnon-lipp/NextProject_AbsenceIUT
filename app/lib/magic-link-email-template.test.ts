import assert from 'node:assert/strict';
import test from 'node:test';
import { createMagicLinkEmailContent } from './magic-link-email-template.ts';

test('magic-link email explains the request and shows its destination', () => {
  const content = createMagicLinkEmailContent(
    new URL('https://absence.iut.example/login/verify?token=abc123'),
  );

  assert.match(content.subject, /valable 15 minutes/);
  assert.match(content.text, /demande de connexion à AbsenceIUT/);
  assert.match(content.text, /ignorez cet e-mail/);
  assert.match(content.text, /https:\/\/absence\.iut\.example\/login\/verify\?token=abc123/);
  assert.match(content.html, /Se connecter à AbsenceIUT/);
  assert.match(content.html, /absence\.iut\.example/);
  assert.match(content.html, /ne peut être utilisé qu'une seule fois/);
});
