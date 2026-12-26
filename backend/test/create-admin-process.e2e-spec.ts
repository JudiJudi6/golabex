import { execFileSync, spawn } from 'node:child_process';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createUser, login, STRONG_PASSWORD, uniqueEmail } from './auth-helpers.js';
import { createApp, testEnvironment } from './create-app.js';

const BACKEND = join(__dirname, '..');
const BUILD = join(BACKEND, 'dist', 'e2e-cli');
const TSC = join(BACKEND, 'node_modules', 'typescript', 'bin', 'tsc');
const BUILD_TIMEOUT_MS = 120_000;
const TEST_TIMEOUT_MS = 30_000;

type CliResult = { code: number | null; output: string };

function runCli(args: string[], input = ''): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(BUILD, 'cli', 'create-admin.js'), ...args], {
      env: { ...testEnvironment(), SystemRoot: process.env['SystemRoot'] },
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
    child.stdin.end(input);
  });
}

describe('create-admin process', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    execFileSync(process.execPath, [TSC, '-p', 'tsconfig.build.json', '--outDir', BUILD], { cwd: BACKEND });
    cpSync(join(BACKEND, 'src', 'auth', 'common-passwords.txt'), join(BUILD, 'auth', 'common-passwords.txt'));
    app = await createApp();
    prisma = app.get(PrismaService);
  }, BUILD_TIMEOUT_MS);

  afterAll(async () => {
    await app.close();
  });

  it(
    'VX04 creates an admin from the first line of stdin and never prints the password',
    async () => {
      const email = uniqueEmail();
      const result = await runCli(['--email', email], `${STRONG_PASSWORD}\nsecond line is ignored\n`);
      expect(result.output).toContain('Admin account created');
      expect(result.code).toBe(0);
      expect(result.output).not.toContain(STRONG_PASSWORD);
      expect(await prisma.user.findUniqueOrThrow({ where: { email } })).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
      expect((await login(app, email)).access).not.toBe('');
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    ['an unknown flag', ['--email', 'admin@example.com', '--password', STRONG_PASSWORD]],
    ['a missing email', []],
    ['a positional argument', ['admin@example.com']],
  ])(
    'VX04 exits with 2 on %s and creates nothing',
    async (_case, args) => {
      const before = await prisma.user.count({ where: { role: 'ADMIN' } });
      const result = await runCli(args, `${STRONG_PASSWORD}\n`);
      expect(result.code).toBe(2);
      expect(result.output).toContain('Usage: node dist/cli/create-admin.js');
      expect(result.output).not.toContain(STRONG_PASSWORD);
      expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(before);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'VX04 exits with 1 on an existing email and leaves the role unchanged',
    async () => {
      const user = await createUser(app);
      const result = await runCli(['--email', user.email], `${STRONG_PASSWORD}\n`);
      expect(result.code).toBe(1);
      expect(result.output).toContain('An account with this email already exists');
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe('BUYER');
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'VX04 exits with 1 on empty input',
    async () => {
      const email = uniqueEmail();
      const result = await runCli(['--email', email]);
      expect(result.code).toBe(1);
      expect(result.output).toContain('Password rejected by the policy');
      expect(await prisma.user.count({ where: { email } })).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
