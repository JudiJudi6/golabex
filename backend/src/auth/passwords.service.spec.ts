import { PasswordsService } from './passwords.service.js';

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
