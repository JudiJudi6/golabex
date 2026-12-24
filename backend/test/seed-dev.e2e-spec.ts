import type { INestApplication } from '@nestjs/common';
import { PasswordsService } from '../src/auth/passwords.service.js';
import { DevSeedService, SEED_BREEDER, SEED_BUYERS, SEED_DECISION_REASON } from '../src/cli/dev-seed.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SecurityEventsService } from '../src/security-events/security-events.service.js';
import { signedInAs } from './auth-helpers.js';
import { createApp } from './create-app.js';

const DEMO_PASSWORD = 'Zq8-local-demo-pass';

describe('seed-dev', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seed: DevSeedService;

  beforeEach(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    seed = new DevSeedService(prisma, app.get(PasswordsService), app.get(SecurityEventsService));
  });

  afterEach(async () => {
    await app.close();
  });

  it('VX03 seeds the E3 accounts once and makes the breeder only through an approved application', async () => {
    await signedInAs(app, 'ADMIN');
    await seed.seedAccounts(DEMO_PASSWORD);
    const runsBefore = await prisma.securityEvent.count({ where: { type: 'SEED_EXECUTED' } });
    const second = await seed.seedAccounts(DEMO_PASSWORD);
    expect(second.created).toEqual([]);
    expect(await prisma.securityEvent.count({ where: { type: 'SEED_EXECUTED' } })).toBe(runsBefore);
    const accounts = await prisma.user.findMany({
      where: { email: { in: [...SEED_BUYERS, SEED_BREEDER] } },
      select: { email: true, role: true, status: true },
      orderBy: { email: 'asc' },
    });
    expect(accounts).toEqual([
      { email: SEED_BREEDER, role: 'BREEDER', status: 'ACTIVE' },
      { email: SEED_BUYERS[0], role: 'BUYER', status: 'ACTIVE' },
      { email: SEED_BUYERS[1], role: 'BUYER', status: 'ACTIVE' },
    ]);
    const application = await prisma.breederApplication.findFirstOrThrow({
      where: { user: { email: SEED_BREEDER } },
      select: { status: true, decisionReason: true, decidedBy: { select: { role: true } } },
    });
    expect(application).toEqual({ status: 'APPROVED', decisionReason: SEED_DECISION_REASON, decidedBy: { role: 'ADMIN' } });
  });
});
