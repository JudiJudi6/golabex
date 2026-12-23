import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { testDatabaseUrls } from './database.js';

export default function globalSetup(): void {
  const backendRoot = join(__dirname, '..');
  execFileSync(process.execPath, [join(backendRoot, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: backendRoot,
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrls().migratorUrl,
      PRISMA_HIDE_UPDATE_MESSAGE: '1',
      CHECKPOINT_DISABLE: '1',
    },
    stdio: 'inherit',
  });
}
