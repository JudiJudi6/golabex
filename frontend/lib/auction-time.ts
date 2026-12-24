export const ENDING_SOON_MS = 2 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function clockOffset(serverNow: string, clientNowMs: number): number {
  return Date.parse(serverNow) - clientNowMs;
}

function endDate(endsAtMs: number, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  })
    .format(new Date(endsAtMs))
    .replace(/^(\w+) (\d+ \w+) (\d\d:\d\d)$/, '$1 $2, $3');
}

export function formatTimeLeft(endsAt: string, nowMs: number, timeZone?: string): string | null {
  const endsAtMs = Date.parse(endsAt);
  const left = endsAtMs - nowMs;
  if (left <= 0) {
    return null;
  }
  const totalSeconds = Math.ceil(left / 1000);
  if (totalSeconds * 1000 >= DAY_MS) {
    return `Ends ${endDate(endsAtMs, timeZone)}`;
  }
  if (totalSeconds * 1000 >= HOUR_MS) {
    return `Ends in ${Math.floor(totalSeconds / 3600)}h ${Math.floor((totalSeconds % 3600) / 60)}m`;
  }
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `Ends in ${minutes}:${seconds}`;
}
