import {
  createSmtpTransporter,
  parseSmtpSettings,
} from './smtp.ts';

export type AbsenceNotificationEmail = {
  recipient: string;
  studentName: string;
  courseTitle: string | null;
  deadlineAt: Date;
  type: 'INITIAL' | 'REMINDER' | 'DEADLINE';
};

export type AbsenceNotificationEmailContent = Pick<
  AbsenceNotificationEmail,
  'studentName' | 'courseTitle' | 'deadlineAt' | 'type'
>;

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

function formatDateTime(date: Date): string {
  return date.toLocaleString('fr-FR', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Paris',
  });
}

export function createAbsenceNotificationEmailContent(
  notification: AbsenceNotificationEmailContent,
): { subject: string; text: string; html: string } {
  const deadlineText = formatDateTime(notification.deadlineAt);
  const courseText = notification.courseTitle
    ? ` pour le cours « ${notification.courseTitle} »`
    : '';
  let title: string;
  let subject: string;
  let message: string;
  let instruction: string;

  if (notification.type === 'INITIAL') {
    title = 'Absence enregistrée';
    subject = 'Absence enregistrée : délai de justification de 48 heures';
    message = `Votre absence${courseText} vient d’être enregistrée. Vous avez 48 heures, jusqu’au ${deadlineText}, pour la justifier.`;
    instruction =
      'Merci de suivre la procédure habituelle de justification auprès de votre établissement.';
  } else if (notification.type === 'REMINDER') {
    title = 'Rappel : justificatif attendu';
    subject = 'Rappel : justifiez votre absence — AbsenceIUT';
    message = `Une absence${courseText} est enregistrée à votre nom. Le délai de 48 heures expire le ${deadlineText}.`;
    instruction =
      'Si vous avez déjà transmis un justificatif, suivez la procédure habituelle de votre établissement.';
  } else {
    title = 'Délai de justification expiré';
    subject = 'Délai dépassé : absence non justifiable — AbsenceIUT';
    message = `Le délai de 48 heures pour justifier votre absence${courseText} a expiré le ${deadlineText}. Cette absence n’est désormais plus justifiable.`;
    instruction =
      'Pour toute question, contactez votre établissement selon la procédure habituelle.';
  }

  const text = `Bonjour ${notification.studentName},

${message}

${instruction}

Ce message automatique concerne une absence enregistrée dans AbsenceIUT.`;
  const safeStudentName = escapeHtml(notification.studentName);
  const safeMessage = escapeHtml(message);
  const safeInstruction = escapeHtml(instruction);
  const html = `<!doctype html>
<html lang="fr">
  <body style="margin:0;background-color:#f3f4f6;color:#1f2937;font-family:Arial,Helvetica,sans-serif">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;padding:24px 12px">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:8px">
            <tr>
              <td style="padding:32px">
                <p style="margin:0 0 24px;color:#1d4ed8;font-size:14px;font-weight:700;letter-spacing:.04em">AbsenceIUT</p>
                <h1 style="margin:0 0 20px;font-size:24px;line-height:1.3">${escapeHtml(title)}</h1>
                <p style="margin:0 0 16px;font-size:16px;line-height:1.6">Bonjour ${safeStudentName},</p>
                <p style="margin:0 0 16px;font-size:16px;line-height:1.6">${safeMessage}</p>
                <p style="margin:0 0 24px;font-size:14px;line-height:1.6">${safeInstruction}</p>
                <hr style="border:0;border-top:1px solid #e5e7eb;margin:0 0 16px">
                <p style="margin:0;color:#6b7280;font-size:12px;line-height:1.5">Message automatique concernant une absence enregistrée dans AbsenceIUT.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendAbsenceNotificationEmail(
  notification: AbsenceNotificationEmail,
): Promise<void> {
  const { settings, emailFrom } = parseSmtpSettings();
  const transporter = createSmtpTransporter(settings);
  const content = createAbsenceNotificationEmailContent(notification);

  try {
    await transporter.sendMail({
      from: emailFrom,
      to: notification.recipient,
      ...content,
    });
  } finally {
    transporter.close();
  }
}
