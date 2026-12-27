import type { StorageService } from '../auctions/storage.service.js';
import type { PasswordsService } from '../auth/passwords.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SecurityEventsService } from '../security-events/security-events.service.js';
import { assertSeedAllowed, assertSeedPassword, DevSeedService, parseEndingIn, SeedError } from './dev-seed.service.js';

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

  it.each([
    [undefined, null],
    ['2', 2],
    ['60', 60],
    ['1', undefined],
    ['61', undefined],
    ['5m', undefined],
    ['-5', undefined],
    ['', undefined],
  ])('VX22 parses --ending-in %s as %s', (value, expected) => {
    expect(parseEndingIn(value)).toBe(expected);
  });

  it('VX03 refuses to seed without an admin account', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue(null) } } as unknown as PrismaService;
    const seed = new DevSeedService(prisma, {} as PasswordsService, {} as SecurityEventsService, {} as StorageService);
    await expect(seed.seedAccounts('Zq8-local-demo-pass')).rejects.toThrow(SeedError);
  });

  it.each([
    ['no demo breeder', null, { id: 'admin' }],
    ['a demo account that is not a breeder', { id: 'breeder', role: 'BUYER' }, { id: 'admin' }],
    ['no admin', { id: 'breeder', role: 'BREEDER' }, null],
  ])('VX03 refuses to seed auctions with %s', async (_case, breeder, admin) => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(breeder), findFirst: jest.fn().mockResolvedValue(admin) },
    } as unknown as PrismaService;
    const seed = new DevSeedService(prisma, {} as PasswordsService, {} as SecurityEventsService, {} as StorageService);
    await expect(seed.seedAuctions()).rejects.toThrow(SeedError);
  });
});
