export type MailTemplates = {
  'verify-email': { token: string };
  'registration-attempt': Record<string, never>;
  'password-reset': { token: string };
  'password-changed': { signedOut: 'all' | 'others' };
  'account-locked': { minutes: number };
  'mfa-enabled': Record<string, never>;
  'mfa-disabled': Record<string, never>;
  'mfa-recovery-code-used': { remaining: number };
  'account-blocked': Record<string, never>;
  'breeder-application-decided': { approved: true } | { approved: false; reason: string };
  outbid: { auctionId: string; auctionTitle: string; currentPrice: number };
  'auction-won': { auctionTitle: string; amount: number; dueAt: Date };
  'auction-sold': { auctionTitle: string; amount: number; dueAt: Date };
  'auction-ended-no-bids': { auctionTitle: string };
  'payment-confirmed': { auctionTitle: string; amount: number; recipient: 'buyer' | 'seller' };
  'auction-blocked': { auctionTitle: string } & ({ recipient: 'winner' } | { recipient: 'seller'; reason: string });
  'security-alert': { type: string; count: number; firstAt: Date; lastAt: Date; requestId: string | null };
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
  'password-changed': ({ signedOut }) =>
    plain(
      'Your GolabEx password was changed',
      signedOut === 'all'
        ? 'Your password was changed and every session was signed out. If this was not you, reset your password now.'
        : 'Your password was changed and your other sessions were signed out. If this was not you, reset your password now.',
    ),
  'account-locked': ({ minutes }) =>
    plain(
      'Your GolabEx account is temporarily locked',
      `After too many failed sign-in attempts your account is locked for ${minutes} minutes. If this was not you, change your password.`,
    ),
  'mfa-enabled': () =>
    plain(
      'Two-factor authentication is on',
      'Two-factor authentication was turned on for your GolabEx account and other sessions were signed out. If this was not you, reset your password now.',
    ),
  'mfa-disabled': () =>
    plain(
      'Two-factor authentication is off',
      'Two-factor authentication was turned off for your GolabEx account and other sessions were signed out. If this was not you, reset your password and turn it back on.',
    ),
  'mfa-recovery-code-used': ({ remaining }) =>
    plain(
      'A recovery code was used to sign in',
      `Someone signed in to your GolabEx account with a recovery code. You have ${remaining} unused codes left. If this was not you, reset your password now.`,
    ),
  'account-blocked': () =>
    plain(
      'Your GolabEx account was blocked',
      'A moderator blocked your GolabEx account and signed out every session. If you think this is a mistake, reply to this email.',
    ),
  'breeder-application-decided': (decision, appOrigin) =>
    decision.approved
      ? withLink(
          'Your breeder application was approved',
          'Your GolabEx breeder application was approved. You can now list pigeons for auction.',
          `${appOrigin}/account/breeder-application`,
        )
      : withLink(
          'Your breeder application was not approved',
          `Your GolabEx breeder application was not approved. Reason from the moderator: ${decision.reason}`,
          `${appOrigin}/account/breeder-application`,
        ),
  outbid: ({ auctionId, auctionTitle, currentPrice }, appOrigin) =>
    withLink(
      'You have been outbid on GolabEx',
      `Someone placed a higher bid on "${auctionTitle}". The current price is ${formatPln(currentPrice)}.`,
      `${appOrigin}/auctions/${encodeURIComponent(auctionId)}`,
    ),
  'auction-won': ({ auctionTitle, amount, dueAt }, appOrigin) =>
    withLink(
      'You won an auction on GolabEx',
      `You won "${auctionTitle}" for ${formatPln(amount)}. Pay by ${formatUtc(dueAt)}, otherwise the sale is cancelled.`,
      `${appOrigin}/account/won`,
    ),
  'auction-sold': ({ auctionTitle, amount, dueAt }, appOrigin) =>
    withLink(
      'Your GolabEx auction ended with a winning bid',
      `"${auctionTitle}" ended at ${formatPln(amount)}. The winner has until ${formatUtc(dueAt)} to pay. We will email you when the payment is confirmed.`,
      `${appOrigin}/breeder/auctions`,
    ),
  'auction-ended-no-bids': ({ auctionTitle }, appOrigin) =>
    withLink(
      'Your GolabEx auction ended without bids',
      `"${auctionTitle}" ended without bids. You can list the pigeon again.`,
      `${appOrigin}/breeder/auctions`,
    ),
  'payment-confirmed': ({ auctionTitle, amount, recipient }, appOrigin) =>
    recipient === 'buyer'
      ? withLink('Your GolabEx payment is confirmed', `We received ${formatPln(amount)} for "${auctionTitle}". Thank you.`, `${appOrigin}/account/won`)
      : withLink(
          'A GolabEx buyer paid for your pigeon',
          `The buyer paid ${formatPln(amount)} for "${auctionTitle}".`,
          `${appOrigin}/breeder/auctions`,
        ),
  'auction-blocked': (data, appOrigin) =>
    data.recipient === 'seller'
      ? withLink(
          'A moderator blocked your GolabEx auction',
          `A moderator blocked "${data.auctionTitle}". It is no longer visible to buyers. Reason from the moderator: ${data.reason}`,
          `${appOrigin}/breeder/auctions`,
        )
      : withLink(
          'An auction you won on GolabEx was removed',
          `A moderator removed "${data.auctionTitle}", so the sale is cancelled. Do not pay for it. If you already paid, we will refund you.`,
          `${appOrigin}/account/won`,
        ),
  'security-alert': ({ type, count, firstAt, lastAt, requestId }, appOrigin) =>
    withLink(
      `GolabEx security alert: ${type}`,
      `${count} high severity ${count === 1 ? 'event' : 'events'} of type ${type} between ${formatUtc(firstAt)} and ${formatUtc(lastAt)}.${requestId === null ? '' : ` Request id of the last one: ${requestId}.`}`,
      `${appOrigin}/admin/events?severity=HIGH&type=${encodeURIComponent(type)}`,
    ),
};

export function renderMail<K extends MailTemplateName>(template: K, data: MailTemplates[K], appOrigin: string): MailContent {
  return renderers[template](data, appOrigin);
}

function formatPln(grosze: number): string {
  return `${(grosze / 100).toFixed(2)} PLN`;
}

function formatUtc(date: Date): string {
  return `${date.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC`;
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
