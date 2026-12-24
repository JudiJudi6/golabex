import type { PasswordsService } from '../auth/passwords.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SecurityEventsService } from '../security-events/security-events.service.js';
import { assertSeedAllowed, assertSeedPassword, DevSeedService, SeedError } from './dev-seed.service.js';

describe('seed-dev guards', () => {
  it.each([undefined, '', 'production', 'staging'])('VX03 refuses NODE_ENV=%s', (nodeEnv) => {
    expect(() => assertSeedAllowed(nodeEnv)).toThrow(SeedError);
  });

  it.each(['development', 'test'])('VX03 allows NODE_ENV=%s', (nodeEnv) => {
    expect(() => assertSeedAllowed(nodeEnv)).not.toThrow();
  });

  it.each([undefined, '', 'short', 'unbelievable', 'buyer1-pigeon-loft-demo'])('VX03 refuses the demo password %s', (password) => {
    expect(() => assertSeedPassword(password)).toThrow(SeedError);
  });

  it('VX03 refuses to seed without an admin account', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue(null) } } as unknown as PrismaService;
    const seed = new DevSeedService(prisma, {} as PasswordsService, {} as SecurityEventsService);
    await expect(seed.seedAccounts('Zq8-local-demo-pass')).rejects.toThrow(SeedError);
  });
});
