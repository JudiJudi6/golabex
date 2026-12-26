import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, errorOf, httpServer, TEST_ORIGIN, testConfig } from './create-app.js';

describe('HTTP security baseline', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await createApp();
  });

  afterEach(async () => {
    await app.close();
  });

  const echo = () => request(httpServer(app)).post('/api/v1/e2e-probe/echo');

  it('D14 rejects a route without @Public() when there is no session', async () => {
    const response = await request(httpServer(app)).get('/api/v1/e2e-probe/private');
    expect(response.status).toBe(401);
    expect(errorOf(response).code).toBe('UNAUTHENTICATED');
  });

  it('D4 rejects a state-changing request without Origin', async () => {
    const response = await echo().send({ name: 'pigeon' });
    expect(response.status).toBe(403);
    expect(errorOf(response).code).toBe('ORIGIN_REJECTED');
  });

  it('D4 rejects a state-changing request from another origin', async () => {
    const response = await echo().set('Origin', 'https://evil.example').send({ name: 'pigeon' });
    expect(response.status).toBe(403);
    expect(errorOf(response).code).toBe('ORIGIN_REJECTED');
  });

  it('VE17 rejects a text/plain body with 415', async () => {
    const response = await echo().set('Origin', TEST_ORIGIN).set('Content-Type', 'text/plain').send('name=pigeon');
    expect(response.status).toBe(415);
    expect(errorOf(response).code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('VE17 accepts application/json with a charset parameter', async () => {
    const response = await echo()
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'application/json; charset=utf-8')
      .send(JSON.stringify({ name: 'pigeon' }));
    expect(response.status).toBe(201);
    expect(response.body).toStrictEqual({ name: 'pigeon' });
  });

  it('D17 rejects a field outside the DTO with 400 and field codes', async () => {
    const response = await echo().set('Origin', TEST_ORIGIN).send({ name: 'pigeon', role: 'ADMIN' });
    expect(response.status).toBe(400);
    expect(errorOf(response).code).toBe('VALIDATION_FAILED');
    expect(errorOf(response).fields).toEqual([{ field: 'role', code: 'whitelistValidation' }]);
  });

  it('D17 rejects malformed JSON with 400 and a request id', async () => {
    const response = await echo().set('Origin', TEST_ORIGIN).set('Content-Type', 'application/json').send('{bad');
    expect(response.status).toBe(400);
    expect(errorOf(response).requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('D17 rejects a JSON body over 100 KB with 413', async () => {
    const response = await echo().set('Origin', TEST_ORIGIN).send({ name: 'x'.repeat(110_000) });
    expect(response.status).toBe(413);
    expect(errorOf(response).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('V34 hides internal error details and returns a request id', async () => {
    const response = await request(httpServer(app)).get('/api/v1/e2e-probe/crash');
    expect(response.status).toBe(500);
    expect(errorOf(response).code).toBe('INTERNAL_ERROR');
    expect(errorOf(response).requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });

  it('V41 sends API security headers without X-Powered-By', async () => {
    const response = await request(httpServer(app)).get('/api/v1/e2e-probe/ping');
    expect(response.status).toBe(200);
    expect(response.headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('VX09 answers the 101st request in a minute with 429, Retry-After and details', async () => {
    const server = httpServer(app);
    for (let i = 0; i < 100; i += 1) {
      await request(server).get('/api/v1/e2e-probe/ping').expect(200);
    }
    const response = await request(server).get('/api/v1/e2e-probe/ping');
    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toMatch(/^\d+$/);
    expect(errorOf(response).code).toBe('TOO_MANY_REQUESTS');
    expect(errorOf(response).details?.['retryAfterSeconds']).toBeGreaterThan(0);
  });
});

describe('API documentation exposure', () => {
  it('V39 serves no Swagger UI in production', async () => {
    const app = await createApp(
      testConfig({
        NODE_ENV: 'production',
        APP_ORIGIN: 'https://golabex.example.test',
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: 're_test',
        MAIL_FROM: 'noreply@example.com',
        SECURITY_ALERT_EMAIL: 'security@example.com',
      }),
    );
    const response = await request(httpServer(app)).get('/api/docs');
    expect(response.status).toBe(404);
    await app.close();
  });

  it('V39 serves Swagger UI outside production with its own CSP', async () => {
    const app = await createApp();
    const response = await request(httpServer(app)).get('/api/docs');
    expect(response.status).toBe(200);
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    await app.close();
  });
});
