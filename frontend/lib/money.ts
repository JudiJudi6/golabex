export const MIN_STARTING_PRICE = 200;

const AMOUNT_PATTERN = /^(\d{1,6})(?:\.(\d{1,2}))?$/;
const GROUPING = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

export function formatPln(grosze: number): string {
  const whole = Math.trunc(grosze / 100);
  const rest = String(Math.abs(grosze % 100)).padStart(2, '0');
  return `${GROUPING.format(whole)}.${rest} PLN`;
}

export function plnInput(grosze: number): string {
  return formatPln(grosze).replace(' PLN', '').replaceAll(',', '');
}

export function parsePln(text: string): number | null {
  const match = AMOUNT_PATTERN.exec(text.trim());
  if (match === null) {
    return null;
  }
  const [, whole, fraction = ''] = match;
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
