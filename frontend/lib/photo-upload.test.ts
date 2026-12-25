import { ApiFailure } from './api-client';
import type { ErrorCodeName } from './error-messages';
import { choiceProblem, formatFileSize, uploadFailureText } from './photo-upload';

const MB = 1024 * 1024;
const file = (name: string, size = MB, type = 'image/jpeg') => ({ name, size, type });
const failure = (status: number, code: ErrorCodeName, details = {}, fields: { field: string; code: string }[] = []) =>
  new ApiFailure(status, code, null, fields, details);

describe('choiceProblem', () => {
  it('accepts files that fit the free slots, size and type', () => {
    expect(choiceProblem([file('a.jpg', 5 * MB), file('b.webp', MB, 'image/webp')], 3)).toBeNull();
  });

  it('rejects too many files, a wrong type and a file over 5 MB', () => {
    expect(choiceProblem([file('a.jpg'), file('b.jpg')], 4)).toBe('You can add 1 more (limit 5).');
    expect(choiceProblem([file('a.svg', MB, 'image/svg+xml')], 0)).toBe("a.svg isn't a JPEG, PNG or WebP image.");
    expect(choiceProblem([file('a.jpg', 5 * MB + 1)], 0)).toBe('a.jpg is larger than 5 MB.');
  });
});

describe('uploadFailureText', () => {
  const files = [file('one.jpg'), file('two.jpg')];

  it('names the rejected file by its index', () => {
    const rejected = failure(415, 'UNSUPPORTED_IMAGE', {}, [{ field: 'photos[1]', code: 'UNSUPPORTED_IMAGE' }]);
    expect(uploadFailureText(rejected, files)).toBe("two.jpg isn't a JPEG, PNG or WebP image. Nothing was uploaded.");
  });

  it('counts the free slots reported by the server', () => {
    expect(uploadFailureText(failure(409, 'PHOTO_LIMIT', { limit: 5, existing: 4 }), files)).toBe(
      'You can add 1 more (limit 5). Nothing was uploaded.',
    );
  });

  it('recognises a 413 from the proxy, which has no JSON body', () => {
    expect(uploadFailureText(failure(413, 'INTERNAL_ERROR'), files)).toBe('Each photo must be 5 MB or smaller. Nothing was uploaded.');
  });

  it('gives the wait in minutes when the hourly limit is reached', () => {
    expect(uploadFailureText(failure(429, 'TOO_MANY_REQUESTS', { retryAfterSeconds: 61 }), files)).toBe(
      'Upload limit reached (20 per hour). Try again in about 2 min. Nothing was uploaded.',
    );
  });

  it('does not claim that nothing was saved when the result is unknown', () => {
    expect(uploadFailureText(failure(0, 'INTERNAL_ERROR'), files)).not.toContain('Nothing was uploaded');
  });
});

describe('formatFileSize', () => {
  it('uses KB below one megabyte and MB above', () => {
    expect(formatFileSize(10)).toBe('1 KB');
    expect(formatFileSize(200 * 1024)).toBe('200 KB');
    expect(formatFileSize(2.5 * MB)).toBe('2.5 MB');
  });
});
