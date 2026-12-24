import { fieldErrors } from './field-messages';

describe('fieldErrors', () => {
  it('uses the shared message for a rule code', () => {
    expect(fieldErrors([{ field: 'password', code: 'passwordTooShort' }])).toEqual({ password: 'Use at least 12 characters.' });
  });

  it('prefers a form override for the field, so a pattern rule on another field does not mention display names', () => {
    const errors = fieldErrors(
      [
        { field: 'farmName', code: 'matches' },
        { field: 'displayName', code: 'matches' },
      ],
      { farmName: 'Use 3-100 characters on one line.' },
    );
    expect(errors['farmName']).toBe('Use 3-100 characters on one line.');
    expect(errors['displayName']).toBe('Use 3-40 letters, digits, spaces, dots, dashes or underscores.');
  });

  it('keeps the first message when a field breaks several rules', () => {
    expect(
      fieldErrors([
        { field: 'reason', code: 'isLength' },
        { field: 'reason', code: 'matches' },
      ], { reason: 'Use 5-500 characters.' }),
    ).toEqual({ reason: 'Use 5-500 characters.' });
  });
});
