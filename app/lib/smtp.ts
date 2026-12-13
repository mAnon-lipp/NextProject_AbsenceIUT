import nodemailer from 'nodemailer';

export type SmtpSettings = {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser?: string;
  smtpPassword?: string;
};

export function createSmtpTransporter(settings: SmtpSettings) {
  return nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    ...(settings.smtpUser && settings.smtpPassword
      ? {
          auth: {
            user: settings.smtpUser,
            pass: settings.smtpPassword,
          },
        }
      : {}),
  });
}

export function parseSmtpSettings(env: NodeJS.ProcessEnv = process.env) {
  const smtpPort = Number(env.SMTP_PORT);
  const smtpSecureValue = env.SMTP_SECURE ?? 'false';
  const smtpUser = env.SMTP_USER;
  const smtpPassword = env.SMTP_PASSWORD;

  if (
    !Number.isInteger(smtpPort) ||
    smtpPort < 1 ||
    smtpPort > 65535 ||
    (smtpSecureValue !== 'true' && smtpSecureValue !== 'false') ||
    Boolean(smtpUser) !== Boolean(smtpPassword) ||
    !env.SMTP_HOST ||
    !env.EMAIL_FROM
  ) {
    throw Object.assign(new Error('SMTP email configuration is invalid.'), {
      code: 'SMTP_CONFIG_INVALID',
    });
  }

  return {
    settings: {
      smtpHost: env.SMTP_HOST,
      smtpPort,
      smtpSecure: smtpSecureValue === 'true',
      smtpUser,
      smtpPassword,
    } satisfies SmtpSettings,
    emailFrom: env.EMAIL_FROM,
  };
}
