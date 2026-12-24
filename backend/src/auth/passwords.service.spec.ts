import { ApiError } from '../common/errors/api-error.js';
import { PasswordsService, Semaphore } from './passwords.service.js';

describe('PasswordsService', () => {
  it('V17 hashes with Argon2id and the OWASP parameters', async () => {
    const passwords = new PasswordsService();
    const hashed = await passwords.hash('blue racing pigeon over Krakow');
    expect(hashed.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true);
    expect(await passwords.verify(hashed, 'blue racing pigeon over Krakow')).toBe(true);
    expect(await passwords.verify(hashed, 'blue racing pigeon over Gdansk')).toBe(false);
    expect(passwords.needsRehash(hashed)).toBe(false);
  });

  it('V17 asks for a rehash when the stored parameters are weaker', () => {
    const weak = '$argon2id$v=19$m=4096,t=1,p=1$c29tZXNhbHRzb21lc2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g';
    expect(new PasswordsService().needsRehash(weak)).toBe(true);
  });
});

describe('Semaphore', () => {
  it('runs at most the allowed number of tasks at once and rejects with SERVICE_BUSY when the queue is full', async () => {
    const semaphore = new Semaphore(2, 1);
    let running = 0;
    let peak = 0;
    const releases: (() => void)[] = [];
    const task = () =>
      semaphore.run(async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise<void>((resolve) => releases.push(resolve));
        running -= 1;
      });
    const accepted = [task(), task(), task()];
    await expect(task()).rejects.toEqual(new ApiError('SERVICE_BUSY'));
    while (releases.length > 0 || running > 0) {
      releases.shift()?.();
      await new Promise((resolve) => setImmediate(resolve));
    }
    await Promise.all(accepted);
    expect(peak).toBe(2);
  });
});
