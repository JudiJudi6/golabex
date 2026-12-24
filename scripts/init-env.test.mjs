import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
let workdir;

function runInitEnv(args = []) {
  return execFileSync(process.execPath, [join(workdir, 'scripts/init-env.mjs'), ...args], { encoding: 'utf8' });
}

function readEnv() {
  return Object.fromEntries(
    readFileSync(join(workdir, '.env'), 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  );
}

before(() => {
  workdir = mkdtempSync(join(tmpdir(), 'golabex-init-env-'));
  mkdirSync(join(workdir, 'scripts'));
  copyFileSync(join(repoRoot, 'scripts/init-env.mjs'), join(workdir, 'scripts/init-env.mjs'));
  copyFileSync(join(repoRoot, '.env.example'), join(workdir, '.env.example'));
});

after(() => {
  rmSync(workdir, { recursive: true, force: true });
});

test('VX02 generates secrets that pass backend validation rules without printing them', () => {
  const output = runInitEnv();
  const env = readEnv();
  assert.ok(Buffer.byteLength(env.JWT_ACCESS_SECRET) >= 32);
  assert.equal(Buffer.from(env.MFA_ENCRYPTION_KEY, 'base64').length, 32);
  assert.ok(env.SEED_DEMO_PASSWORD.length >= 12);
  assert.equal(env.MAIL_TRANSPORT, 'mailpit');
  for (const name of ['POSTGRES_PASSWORD', 'DB_MIGRATOR_PASSWORD', 'DB_APP_PASSWORD', 'JWT_ACCESS_SECRET']) {
    assert.ok(!output.includes(env[name]), `${name} value leaked to output`);
  }
});

test('VX02 second run leaves the file unchanged', () => {
  const before = readFileSync(join(workdir, '.env'), 'utf8');
  runInitEnv();
  assert.equal(readFileSync(join(workdir, '.env'), 'utf8'), before);
});

test('VX02 keeps an existing value', () => {
  const path = join(workdir, '.env');
  writeFileSync(path, readFileSync(path, 'utf8').replace(/^JWT_ACCESS_SECRET=.*$/m, 'JWT_ACCESS_SECRET='));
  writeFileSync(path, readFileSync(path, 'utf8').replace(/^DB_APP_PASSWORD=.*$/m, 'DB_APP_PASSWORD=kept-by-user'));
  runInitEnv();
  const env = readEnv();
  assert.equal(env.DB_APP_PASSWORD, 'kept-by-user');
  assert.ok(env.JWT_ACCESS_SECRET.length > 0);
});

test('VX02 leaves .env readable only by its owner', { skip: process.platform === 'win32' }, () => {
  const path = join(workdir, '.env');
  chmodSync(path, 0o644);
  runInitEnv();
  assert.equal(statSync(path).mode & 0o777, 0o600);
});

test('VX02 rejects unexpected arguments with exit code 2', () => {
  assert.throws(() => runInitEnv(['--force']), (error) => error.status === 2);
});
