import { ApiFailure } from './api-client';
import { checkedReason } from './reason';

describe('checkedReason', () => {
  it('passes a reason of 5-500 characters through unchanged', () => {
    expect(checkedReason('Fake registry number')).toBe('Fake registry number');
    expect(checkedReason('x'.repeat(500))).toHaveLength(500);
  });

  it('stops the request when the reason is missing, blank, too short or too long', () => {
    for (const value of [undefined, '', '    ', '  ab  ', 'abcd', 'x'.repeat(501)]) {
      expect(() => checkedReason(value)).toThrow(ApiFailure);
    }
    try {
      checkedReason('abc');
    } catch (error) {
      expect(error).toMatchObject({ code: 'VALIDATION_FAILED', fields: [{ field: 'reason', code: 'isLength' }] });
    }
  });
});
