import { join } from 'node:path';

const TEST_DATABASE = process.env['E2E_SECOND_SHARD'] === '1' ? 'golabex_test_2' : 'golabex_test';
const DEFAULT_DEV_DB_PORT = '5432';

export type TestDatabaseUrls = { appUrl: string; migratorUrl: string };

export function testDatabaseUrls(): TestDatabaseUrls {
  if (process.env['DB_APP_PASSWORD'] === undefined) {
    process.loadEnvFile(join(__dirname, '../../.env'));
  }
  const host = process.env['TEST_DB_HOST'] ?? `127.0.0.1:${process.env['DEV_DB_PORT'] || DEFAULT_DEV_DB_PORT}`;
  return {
    appUrl: `postgresql://golabex_app:${required('DB_APP_PASSWORD')}@${host}/${TEST_DATABASE}`,
    migratorUrl: `postgresql://golabex_migrator:${required('DB_MIGRATOR_PASSWORD')}@${host}/${TEST_DATABASE}`,
  };
}

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} is missing. Fix: run pnpm env:init in the repository root`);
  }
  return value;
}
