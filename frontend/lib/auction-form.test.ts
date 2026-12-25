import { checkDraft } from './auction-form';

const YEAR = 2026;
const VALID = {
  ringNumber: ' pl-0420-24-1234 ',
  breed: 'RACING_HOMER',
  sex: 'MALE',
  hatchYear: '2024',
  title: '  Fast racer  ',
  description: '',
  startingPrice: '150.5',
  duration: '72',
};

describe('checkDraft', () => {
  it('builds the request body from valid text values', () => {
    expect(checkDraft(VALID, YEAR)).toEqual({
      errors: {},
      body: {
        ringNumber: 'PL-0420-24-1234',
        breed: 'RACING_HOMER',
        sex: 'MALE',
        hatchYear: 2024,
        title: 'Fast racer',
        description: '',
        startingPrice: 15_050,
        durationHours: 72,
      },
    });
  });

  it('reports every missing field in form order', () => {
    const { body, errors } = checkDraft({}, YEAR);
    expect(body).toBeNull();
    expect(Object.keys(errors)).toEqual(['ringNumber', 'breed', 'sex', 'hatchYear', 'title', 'startingPrice', 'durationHours']);
  });

  it.each([
    ['ringNumber', { ringNumber: 'PL-1' }],
    ['breed', { breed: 'EAGLE' }],
    ['hatchYear', { hatchYear: '1989' }],
    ['hatchYear', { hatchYear: '2027' }],
    ['title', { title: ' abc ' }],
    ['startingPrice', { startingPrice: '1.99' }],
    ['startingPrice', { startingPrice: '1e3' }],
    ['durationHours', { duration: '48' }],
    ['durationHours', { duration: 'custom', durationHours: '0' }],
    ['durationHours', { duration: 'custom', durationHours: '337' }],
    ['durationHours', { duration: 'custom', durationHours: '1.5' }],
  ])('rejects a wrong %s: %j', (field, change) => {
    const { body, errors } = checkDraft({ ...VALID, ...change }, YEAR);
    expect(body).toBeNull();
    expect(Object.keys(errors)).toEqual([field]);
  });

  it('accepts a custom duration at both limits', () => {
    expect(checkDraft({ ...VALID, duration: 'custom', durationHours: '1' }, YEAR).body?.durationHours).toBe(1);
    expect(checkDraft({ ...VALID, duration: 'custom', durationHours: '336' }, YEAR).body?.durationHours).toBe(336);
  });
});
