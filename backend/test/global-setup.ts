import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { Client } from 'pg';
import { testDatabaseUrls } from './database';

export default async function globalSetup(): Promise<void> {
  const backendRoot = join(__dirname, '..');
  const { migratorUrl } = testDatabaseUrls();
  execFileSync(process.execPath, [join(backendRoot, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: backendRoot,
    env: { ...process.env, DATABASE_URL: migratorUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' },
    stdio: 'inherit',
  });
  const client = new Client({ connectionString: migratorUrl });
  await client.connect();
  try {
    await client.query('TRUNCATE security_events, refresh_tokens, sessions, email_tokens, users CASCADE');
  } finally {
    await client.end();
  }
}
