import type { INestApplication } from '@nestjs/common';
import { Client } from 'pg';
import request from 'supertest';
import { createApp, httpServer } from './create-app.js';
import { testDatabaseUrls } from './database.js';

async function connect(url: string): Promise<Client> {
  const client = new Client({ connectionString: url });
  await client.connect();
  return client;
}

async function insertSecurityEvent(client: Client): Promise<void> {
  await client.query("INSERT INTO security_events (type, severity) VALUES ('E2E_PROBE', 'INFO')");
}

describe('database roles', () => {
  const urls = testDatabaseUrls();
  let app: Client;
  let migrator: Client;

  beforeAll(async () => {
    app = await connect(urls.appUrl);
    migrator = await connect(urls.migratorUrl);
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  afterEach(async () => {
    await app.query('ROLLBACK');
    await migrator.query('ROLLBACK');
  });

  it('VX11 lets golabex_app insert security events', async () => {
    await app.query('BEGIN');
    await expect(insertSecurityEvent(app)).resolves.toBeUndefined();
  });

  it.each([
    ['UPDATE security_events', "UPDATE security_events SET type = 'X'"],
    ['DELETE FROM security_events', 'DELETE FROM security_events'],
    ['UPDATE bids', 'UPDATE bids SET amount = 1'],
    ['DELETE FROM auction_revisions', 'DELETE FROM auction_revisions'],
    ['UPDATE stripe_events', "UPDATE stripe_events SET type = 'X'"],
    ['SELECT _prisma_migrations', 'SELECT * FROM _prisma_migrations'],
    ['CREATE TABLE', 'CREATE TABLE e2e_probe (id int)'],
    ['TRUNCATE users', 'TRUNCATE users'],
  ])('VX11 denies golabex_app: %s', async (_name, sql) => {
    await app.query('BEGIN');
    await expect(app.query(sql)).rejects.toThrow(/permission denied/);
  });

  it('VX11 denies golabex_app a connection to the postgres database', async () => {
    await expect(connect(urls.appUrl.replace(/\/golabex_test(_2)?$/, '/postgres'))).rejects.toThrow(/permission denied/);
  });

  it('V36 trigger rejects UPDATE of security events even for the table owner', async () => {
    await migrator.query('BEGIN');
    await insertSecurityEvent(migrator);
    await expect(migrator.query("UPDATE security_events SET type = 'X'")).rejects.toThrow(/append-only/);
  });
});

describe('health with database', () => {
  let nest: INestApplication;

  beforeAll(async () => {
    nest = await createApp();
  });

  afterAll(async () => {
    await nest.close();
  });

  it('returns ok when the database answers', async () => {
    const response = await request(httpServer(nest)).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({ status: 'ok' });
  });
});
