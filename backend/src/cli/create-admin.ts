import 'reflect-metadata';
import { parseArgs } from 'node:util';
import { type DynamicModule, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdminAccountError, AdminAccountsService } from '../auth/admin-accounts.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { type AppConfig, parseConfig } from '../config/app-config.js';
import { ConfigModule } from '../config/config.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SecurityEventsModule } from '../security-events/security-events.module.js';

const USAGE = 'Usage: node dist/cli/create-admin.js --email <email> [--reset-mfa]  (the password is read from stdin)';
const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
const CTRL_C = '\u0003';
const BACKSPACE = new Set(['\u007f', '\b']);

@Module({})
class CliModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: CliModule,
      imports: [ConfigModule.register(config), PrismaModule, SecurityEventsModule, AuthModule, ThrottlerModule.forRoot([])],
    };
  }
}

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    let value = '';
    const finish = () => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write('\n');
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          finish();
          resolve(value);
          return;
        }
        if (char === CTRL_C) {
          finish();
          reject(new AdminAccountError('Cancelled'));
          return;
        }
        value = BACKSPACE.has(char) ? value.slice(0, -1) : value + char;
      }
    };
    process.stderr.write(prompt);
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.on('data', onData);
    input.resume();
  });
}

async function readPiped(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8').split(/\r?\n/)[0] ?? '';
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    return readPiped();
  }
  const password = await readHidden('Password: ');
  if ((await readHidden('Repeat password: ')) !== password) {
    throw new AdminAccountError('Passwords do not match');
  }
  return password;
}

function parseCommand(): { email: string; resetMfa: boolean } | null {
  try {
    const { values } = parseArgs({
      options: { email: { type: 'string' }, 'reset-mfa': { type: 'boolean', default: false } },
      strict: true,
    });
    return values.email === undefined ? null : { email: values.email, resetMfa: values['reset-mfa'] };
  } catch {
    return null;
  }
}

async function run(): Promise<number> {
  const command = parseCommand();
  if (command === null) {
    console.error(USAGE);
    return EXIT_USAGE;
  }
  const parsed = parseConfig(process.env);
  if (!parsed.ok) {
    parsed.errors.forEach((line) => console.error(line));
    return EXIT_FAILED;
  }
  const app = await NestFactory.createApplicationContext(CliModule.register(parsed.config), { logger: ['error'] });
  try {
    const accounts = app.get(AdminAccountsService);
    if (command.resetMfa) {
      await accounts.resetMfa(command.email);
      console.log('MFA reset; every session of the account was signed out.');
    } else {
      await accounts.createAdmin(command.email, await readPassword());
      console.log('Admin account created. Sign in and set up two-factor authentication.');
    }
    return EXIT_OK;
  } catch (error) {
    if (error instanceof AdminAccountError) {
      console.error(error.message);
      return EXIT_FAILED;
    }
    throw error;
  } finally {
    await app.close();
  }
}

run().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Unexpected error');
    process.exit(EXIT_FAILED);
  },
);
