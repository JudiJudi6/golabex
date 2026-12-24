import { Injectable } from '@nestjs/common';
import { passwordPolicyViolations } from '../auth/password-policy.js';
import { PasswordsService } from '../auth/passwords.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';

export class SeedError extends Error {}

export const SEED_ALLOWED_ENVS: ReadonlySet<string> = new Set(['development', 'test']);
export const SEED_BUYERS = ['buyer1@example.test', 'buyer2@example.test'] as const;
export const SEED_BREEDER = 'breeder1@example.test';
export const SEED_DECISION_REASON = 'seed-dev';

const SEED_APPLICATION = {
  farmName: 'Demo Loft',
  registryNumber: 'PL-DEMO-001',
  region: 'Malopolska',
  motivation: 'Demo breeder account created by seed-dev for local testing.',
} as const;

export type SeedReport = { part: 'accounts'; created: string[] };

export function assertSeedAllowed(nodeEnv: string | undefined): void {
  if (nodeEnv === undefined || !SEED_ALLOWED_ENVS.has(nodeEnv)) {
    throw new SeedError('seed-dev runs only with NODE_ENV=development or NODE_ENV=test');
  }
}

export function assertSeedPassword(password: string | undefined): string {
  const emails = [...SEED_BUYERS, SEED_BREEDER];
  if (password === undefined || password === '' || emails.some((email) => passwordPolicyViolations(password, email).length > 0)) {
    throw new SeedError('SEED_DEMO_PASSWORD is missing or too weak; run node scripts/init-env.mjs');
  }
  return password;
}

@Injectable()
export class DevSeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly events: SecurityEventsService,
  ) {}

  async seedAccounts(password: string): Promise<SeedReport> {
    const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (admin === null) {
      throw new SeedError('No admin account; create one first with node dist/cli/create-admin.js --email <email>');
    }
    if ((await this.prisma.user.findUnique({ where: { email: SEED_BREEDER }, select: { id: true } })) !== null) {
      return { part: 'accounts', created: [] };
    }
    const passwordHash = await this.passwords.hash(password);
    const verified = { passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date() } as const;
    const created = [...SEED_BUYERS, SEED_BREEDER];
    await this.prisma.$transaction(async (tx) => {
      for (const email of SEED_BUYERS) {
        await tx.user.create({ data: { email, displayName: email.split('@')[0] ?? email, ...verified } });
      }
      const breeder = await tx.user.create({ data: { email: SEED_BREEDER, displayName: 'Demo Breeder', ...verified }, select: { id: true } });
      await tx.breederApplication.create({
        data: { ...SEED_APPLICATION, userId: breeder.id, status: 'APPROVED', decidedById: admin.id, decisionReason: SEED_DECISION_REASON },
      });
      await tx.user.update({ where: { id: breeder.id }, data: { role: 'BREEDER' } });
      await this.events.record({ type: 'SEED_EXECUTED', severity: 'INFO', details: { part: 'accounts', created } }, tx);
    });
    return { part: 'accounts', created };
  }
}
