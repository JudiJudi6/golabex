import { DURATION_HOURS, DURATION_PRESETS, MIN_HATCH_YEAR, PIGEON_BREEDS, PIGEON_SEXES, type PigeonBreed, type PigeonSex } from './auctions';
import { pickAllowed } from './list-query';
import { MIN_STARTING_PRICE, parsePln } from './money';

export type DraftBody = {
  ringNumber: string;
  breed: PigeonBreed;
  sex: PigeonSex;
  hatchYear: number;
  title: string;
  description: string;
  startingPrice: number;
  durationHours: number;
};

export type DraftCheck = { body: DraftBody | null; errors: Record<string, string> };

export const RING_NUMBER_PATTERN = /^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$/;
export const TITLE_LENGTH = { min: 5, max: 100 } as const;
export const DESCRIPTION_MAX_LENGTH = 2000;
export const CUSTOM_DURATION = 'custom';

const YEAR_PATTERN = /^[0-9]{4}$/;
const HOURS_PATTERN = /^[0-9]{1,3}$/;

export function draftFieldMessages(currentYear: number): Readonly<Record<string, string>> {
  return {
    ringNumber: 'Use the format PL-0420-24-1234.',
    breed: 'Choose a breed.',
    sex: 'Choose the sex.',
    hatchYear: `Enter a year between ${MIN_HATCH_YEAR} and ${currentYear}.`,
    title: `Use ${TITLE_LENGTH.min}-${TITLE_LENGTH.max} characters on one line.`,
    description: `Use plain text, up to ${DESCRIPTION_MAX_LENGTH} characters.`,
    startingPrice: 'Enter at least 2.00 PLN, like 150 or 150.50.',
    durationHours: `Enter ${DURATION_HOURS.min}-${DURATION_HOURS.max} hours.`,
  };
}

function readHours(duration: string | undefined, hours: string | undefined): number | null {
  const preset = DURATION_PRESETS.find((option) => String(option.hours) === duration);
  if (preset !== undefined) {
    return preset.hours;
  }
  if (duration !== CUSTOM_DURATION) {
    return null;
  }
  const text = (hours ?? '').trim();
  const value = HOURS_PATTERN.test(text) ? Number(text) : Number.NaN;
  return value >= DURATION_HOURS.min && value <= DURATION_HOURS.max ? value : null;
}

export function checkDraft(values: Readonly<Partial<Record<string, string>>>, currentYear: number): DraftCheck {
  const messages = draftFieldMessages(currentYear);
  const errors: Record<string, string> = {};
  const fail = (field: string) => {
    errors[field] = messages[field] ?? 'Check this field.';
  };

  const ringNumber = (values['ringNumber'] ?? '').trim().toUpperCase();
  if (!RING_NUMBER_PATTERN.test(ringNumber)) {
    fail('ringNumber');
  }
  const breed = pickAllowed(values['breed'] ?? null, PIGEON_BREEDS);
  if (breed === null) {
    fail('breed');
  }
  const sex = pickAllowed(values['sex'] ?? null, PIGEON_SEXES);
  if (sex === null) {
    fail('sex');
  }
  const yearText = (values['hatchYear'] ?? '').trim();
  const hatchYear = YEAR_PATTERN.test(yearText) ? Number(yearText) : Number.NaN;
  if (!(hatchYear >= MIN_HATCH_YEAR && hatchYear <= currentYear)) {
    fail('hatchYear');
  }
  const title = (values['title'] ?? '').trim();
  if (title.length < TITLE_LENGTH.min || title.length > TITLE_LENGTH.max) {
    fail('title');
  }
  const description = values['description'] ?? '';
  if (description.length > DESCRIPTION_MAX_LENGTH) {
    fail('description');
  }
  const startingPrice = parsePln(values['startingPrice'] ?? '');
  if (startingPrice === null || startingPrice < MIN_STARTING_PRICE) {
    fail('startingPrice');
  }
  const durationHours = readHours(values['duration'], values['durationHours']);
  if (durationHours === null) {
    fail('durationHours');
  }

  if (Object.keys(errors).length > 0 || breed === null || sex === null || startingPrice === null || durationHours === null) {
    return { body: null, errors };
  }
  return { body: { ringNumber, breed, sex, hatchYear, title, description, startingPrice, durationHours }, errors };
}
