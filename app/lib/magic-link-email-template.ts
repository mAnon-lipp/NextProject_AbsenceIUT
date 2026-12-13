function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };

    return entities[character];
  });
}

export function createMagicLinkEmailContent(loginUrl: URL): {
  subject: string;
  text: string;
  html: string;
} {
  const url = loginUrl.toString();
  const safeUrl = escapeHtml(url);
  const safeHost = escapeHtml(loginUrl.host);

  return {
    subject: 'Votre lien de connexion à AbsenceIUT (valable 15 minutes)',
    text: `Bonjour,

Une demande de connexion à AbsenceIUT a été effectuée avec cette adresse e-mail.

Pour vous connecter, utilisez le lien suivant. Il expire dans 15 minutes :
${url}

Ce lien est personnel : ne le transférez pas et ne le partagez pas.
Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail. Aucune action n'est nécessaire.

AbsenceIUT
Message automatique`,
    html: `<!doctype html>
<html lang="fr">
  <body style="margin:0;background-color:#f3f4f6;color:#1f2937;font-family:Arial,Helvetica,sans-serif">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;padding:24px 12px">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:8px">
            <tr>
              <td style="padding:32px">
                <p style="margin:0 0 24px;color:#1d4ed8;font-size:14px;font-weight:700;letter-spacing:.04em">AbsenceIUT</p>
                <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3">Votre lien de connexion</h1>
                <p style="margin:0 0 16px;font-size:16px;line-height:1.6">Une demande de connexion à AbsenceIUT a été effectuée avec cette adresse e-mail.</p>
                <p style="margin:0 0 24px;font-size:16px;line-height:1.6">Pour accéder à votre compte, cliquez sur le bouton ci-dessous :</p>
                <p style="margin:0 0 24px">
                  <a href="${safeUrl}" style="display:inline-block;border-radius:6px;background-color:#1d4ed8;padding:12px 20px;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none">Se connecter à AbsenceIUT</a>
                </p>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6">Ce lien est valable 15 minutes et ne peut être utilisé qu'une seule fois. Ne le transférez pas et ne le partagez pas.</p>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6">Le lien vous redirigera vers <strong>${safeHost}</strong>.</p>
                <p style="margin:0 0 24px;font-size:14px;line-height:1.6">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail. Aucune action n'est nécessaire.</p>
                <hr style="border:0;border-top:1px solid #e5e7eb;margin:0 0 16px">
                <p style="margin:0;color:#6b7280;font-size:12px;line-height:1.5">AbsenceIUT · Message automatique</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}
