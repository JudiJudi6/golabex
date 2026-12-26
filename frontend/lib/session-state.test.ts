import { ApiFailure } from './api-client';
import { isOtherAccount, statusAfterFailedCheck } from './session-state';

const signedOut = new ApiFailure(401, 'UNAUTHENTICATED', null);
const outages = [new ApiFailure(429, 'TOO_MANY_REQUESTS', null), new ApiFailure(503, 'SERVICE_BUSY', null), new TypeError('Failed to fetch')];

describe('session state', () => {
  it('VX14 signs the page out only when the server says there is no session', () => {
    expect(statusAfterFailedCheck('user', signedOut)).toBe('guest');
    expect(statusAfterFailedCheck('loading', signedOut)).toBe('guest');
  });

  it.each(outages)('VX14 keeps a signed-in page signed in when the check fails with %s', (outage) => {
    expect(statusAfterFailedCheck('user', outage)).toBe('user');
    expect(statusAfterFailedCheck('guest', outage)).toBe('guest');
  });

  it.each(outages)('VX14 never calls a visitor a guest when the first check fails with %s', (outage) => {
    expect(statusAfterFailedCheck('loading', outage)).toBe('unavailable');
    expect(statusAfterFailedCheck('unavailable', outage)).toBe('unavailable');
  });

  it('VX14 notices another account behind the same cookies', () => {
    expect(isOtherAccount('a', 'b')).toBe(true);
    expect(isOtherAccount('a', 'a')).toBe(false);
    expect(isOtherAccount(null, 'b')).toBe(false);
  });
});
