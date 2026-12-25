export function formatClock(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone }).format(new Date(iso));
}

export function formatBidTime(iso: string, nowMs: number, timeZone?: string): string {
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone });
  const date = day.format(new Date(iso));
  return date === day.format(new Date(nowMs)) ? formatClock(iso, timeZone) : `${date}, ${formatClock(iso, timeZone)}`;
}

const DATE_TIME = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
} as const satisfies Intl.DateTimeFormatOptions;

export function formatDateTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', { ...DATE_TIME, timeZone }).format(new Date(iso));
}

export function formatTimestamp(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', { ...DATE_TIME, second: '2-digit', timeZone }).format(new Date(iso));
}

export const SHORT_WAIT_SECONDS = 120;
const MINUTE = 60;
const HOUR = 60 * MINUTE;

export function formatWait(seconds: number): string {
  if (seconds <= SHORT_WAIT_SECONDS) {
    return `about ${seconds} s`;
  }
  return seconds <= 2 * HOUR ? `about ${Math.ceil(seconds / MINUTE)} min` : `about ${Math.ceil(seconds / HOUR)} h`;
}
