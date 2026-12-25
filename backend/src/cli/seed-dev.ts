import 'reflect-metadata';
import { parseArgs } from 'node:util';
import { type DynamicModule, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PasswordsService } from '../auth/passwords.service.js';
import { type AppConfig, parseConfig } from '../config/app-config.js';
import { ConfigModule } from '../config/config.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SecurityEventsModule } from '../security-events/security-events.module.js';
import { assertSeedAllowed, assertSeedPassword, DevSeedService, parseEndingIn, SeedError } from './dev-seed.service.js';

const USAGE = 'Usage: node dist/cli/seed-dev.js [--ending-in <2-60 minutes>]  (demo password from SEED_DEMO_PASSWORD)';
const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;

@Module({})
class SeedModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: SeedModule,
      imports: [ConfigModule.register(config), PrismaModule, SecurityEventsModule],
      providers: [PasswordsService, DevSeedService],
    };
  }
}

function endingInOption(): number | null | undefined {
  try {
    const { values } = parseArgs({ options: { 'ending-in': { type: 'string' } }, strict: true });
    return parseEndingIn(values['ending-in']);
  } catch {
    return undefined;
  }
}

async function run(): Promise<number> {
  const endingIn = endingInOption();
  if (endingIn === undefined) {
    console.error(USAGE);
    return EXIT_USAGE;
  }
  try {
    assertSeedAllowed(process.env.NODE_ENV);
    const password = assertSeedPassword(process.env.SEED_DEMO_PASSWORD);
    const parsed = parseConfig(process.env);
    if (!parsed.ok) {
      parsed.errors.forEach((line) => console.error(line));
      return EXIT_FAILED;
    }
    const app = await NestFactory.createApplicationContext(SeedModule.register(parsed.config), { logger: ['error'] });
    try {
      const seed = app.get(DevSeedService);
      const reports = [await seed.seedAccounts(password), await seed.seedAuctions(), await seed.seedPayments()];
      if (endingIn !== null) {
        reports.push(await seed.seedEndingSoon(endingIn));
      }
      for (const report of reports) {
        console.log(report.created.length === 0 ? `already seeded: ${report.part}` : `seeded ${report.part}: ${report.created.join(', ')}`);
      }
      return EXIT_OK;
    } finally {
      await app.close();
    }
  } catch (error) {
    if (error instanceof SeedError) {
      console.error(error.message);
      return EXIT_FAILED;
    }
    throw error;
  }
}

run().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Unexpected error');
    process.exit(EXIT_FAILED);
  },
);
