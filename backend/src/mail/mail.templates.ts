export type MailTemplates = {
  'verify-email': { token: string };
  'registration-attempt': Record<string, never>;
  'password-reset': { token: string };
  'password-changed': Record<string, never>;
  'account-locked': { minutes: number };
};

export type MailTemplateName = keyof MailTemplates;

export type MailContent = { subject: string; text: string; html: string };

type Renderers = { [K in MailTemplateName]: (data: MailTemplates[K], appOrigin: string) => MailContent };

const renderers: Renderers = {
  'verify-email': ({ token }, appOrigin) =>
    withLink(
      'Confirm your GolabEx email address',
      'Confirm your email address to activate your GolabEx account. The link is valid for 24 hours.',
      `${appOrigin}/verify-email#token=${encodeURIComponent(token)}`,
    ),
  'registration-attempt': (_data, appOrigin) =>
    withLink(
      'Someone tried to create a GolabEx account with your email',
      'Someone tried to create a GolabEx account with your email address. You already have an account. If you forgot your password, you can reset it.',
      `${appOrigin}/forgot-password`,
    ),
  'password-reset': ({ token }, appOrigin) =>
    withLink(
      'Reset your GolabEx password',
      'Use this link to set a new password. It is valid for 30 minutes. If you did not ask for a reset, ignore this email.',
      `${appOrigin}/reset-password#token=${encodeURIComponent(token)}`,
    ),
  'password-changed': () =>
    plain(
      'Your GolabEx password was changed',
      'Your password was changed and every session was signed out. If this was not you, reset your password now.',
    ),
  'account-locked': ({ minutes }) =>
    plain(
      'Your GolabEx account is temporarily locked',
      `After too many failed sign-in attempts your account is locked for ${minutes} minutes. If this was not you, change your password.`,
    ),
};

export function renderMail<K extends MailTemplateName>(template: K, data: MailTemplates[K], appOrigin: string): MailContent {
  return renderers[template](data, appOrigin);
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function plain(subject: string, body: string): MailContent {
  return { subject, text: body, html: `<p>${escapeHtml(body)}</p>` };
}

function withLink(subject: string, body: string, link: string): MailContent {
  return {
    subject,
    text: `${body}\n\n${link}`,
    html: `<p>${escapeHtml(body)}</p><p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
  };
}
