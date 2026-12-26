import { ApiFailure } from './api-client';
import { reportBody } from './reports';

function rejectedField(values: Record<string, string>): string | undefined {
  try {
    reportBody(values);
    return undefined;
  } catch (error) {
    return error instanceof ApiFailure ? error.fields[0]?.field : 'unexpected error';
  }
}

describe('reportBody', () => {
  it('leaves empty details out when the reason explains itself', () => {
    expect(reportBody({ reason: 'FAKE_RING', details: '  ' })).toEqual({ reason: 'FAKE_RING' });
    expect(reportBody({ reason: 'FRAUD', details: ' Asked for cash. ' })).toEqual({ reason: 'FRAUD', details: 'Asked for cash.' });
  });

  it('points at the field to correct', () => {
    expect(rejectedField({ details: 'Asked for cash.' })).toBe('reason');
    expect(rejectedField({ reason: 'SPAM' })).toBe('reason');
    expect(rejectedField({ reason: 'OTHER', details: '' })).toBe('details');
    expect(rejectedField({ reason: 'FRAUD', details: 'short' })).toBe('details');
    expect(rejectedField({ reason: 'FRAUD', details: 'x'.repeat(1001) })).toBe('details');
  });
});
