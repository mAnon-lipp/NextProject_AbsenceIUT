import 'server-only';

import { z } from 'zod';
import { createMagicLinkEmailContent } from './magic-link-email-template';
import { createSmtpTransporter } from './smtp';

const EmailSettingsSchema = z.object({
  appBaseUrl: z.string().url(),
  smtpHost: z.string().min(1),
  smtpPort: z.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  smtpUser: z.string().optional(),
  smtpPassword: z.string().optional(),
  emailFrom: z.string().min(1),
});

function getEmailSettings() {
  const smtpPort = Number(process.env.SMTP_PORT);
  const smtpSecureValue = process.env.SMTP_SECURE ?? 'false';
  const smtpUser = process.env.SMTP_USER;
  const smtpPassword = process.env.SMTP_PASSWORD;

  if (
    !Number.isInteger(smtpPort) ||
    (smtpSecureValue !== 'true' && smtpSecureValue !== 'false') ||
    Boolean(smtpUser) !== Boolean(smtpPassword)
  ) {
    throw Object.assign(
      new Error('Magic-link email configuration is invalid.'),
      { code: 'EMAIL_CONFIG_INVALID' },
    );
  }

  const parsedSettings = EmailSettingsSchema.safeParse({
    appBaseUrl: process.env.APP_BASE_URL,
    smtpHost: process.env.SMTP_HOST,
    smtpPort,
    smtpSecure: smtpSecureValue === 'true',
    smtpUser,
    smtpPassword,
    emailFrom: process.env.EMAIL_FROM,
  });

  if (!parsedSettings.success) {
    throw Object.assign(
      new Error('Magic-link email configuration is incomplete.'),
      { code: 'EMAIL_CONFIG_INCOMPLETE' },
    );
  }

  const appBaseUrl = new URL(parsedSettings.data.appBaseUrl);
  if (
    appBaseUrl.username ||
    appBaseUrl.password ||
    (appBaseUrl.protocol !== 'https:' &&
      !(process.env.NODE_ENV !== 'production' && appBaseUrl.protocol === 'http:'))
  ) {
    throw Object.assign(
      new Error('APP_BASE_URL must be a valid HTTPS application URL.'),
      { code: 'APP_BASE_URL_INVALID' },
    );
  }

  return { ...parsedSettings.data, appBaseUrl };
}

export async function sendMagicLinkEmail(
  recipient: string,
  token: string,
): Promise<void> {
  const settings = getEmailSettings();
  const transporter = createSmtpTransporter(settings);
  const loginUrl = new URL('/login/verify', settings.appBaseUrl);
  loginUrl.searchParams.set('token', token);
  const content = createMagicLinkEmailContent(loginUrl);

  await transporter.sendMail({
    from: settings.emailFrom,
    to: recipient,
    ...content,
  });
}
