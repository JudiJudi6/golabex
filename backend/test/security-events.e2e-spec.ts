import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SecurityEventsService } from '../src/security-events/security-events.service.js';
import { createApp, httpServer } from './create-app.js';

describe('Security events', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await createApp();
  });

  afterEach(async () => {
    await app.close();
  });

  const rejectedOrigins = (ip: string) =>
    app.get(PrismaService).securityEvent.findMany({ where: { type: 'ORIGIN_REJECTED', ip }, orderBy: { createdAt: 'asc' } });

  it('VE18 writes the first rejected Origin at once and one summary row after the window closes', async () => {
    const ip = '203.0.113.10';
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await request(httpServer(app))
        .post('/api/v1/e2e-probe/echo')
        .set('X-Forwarded-For', ip)
        .set('Origin', 'https://evil.example')
        .send({ name: 'pigeon' });
      expect(response.status).toBe(403);
    }
    const immediate = await rejectedOrigins(ip);
    expect(immediate.map((row) => row.details)).toEqual([{ count: 1 }]);

    await app.get(SecurityEventsService).flush(true);

    const flushed = await rejectedOrigins(ip);
    expect(flushed).toHaveLength(2);
    expect(flushed[1]?.details).toMatchObject({ count: 3, aggregated: true });
    expect(flushed[1]?.severity).toBe('WARN');
  });

  it('VE18 writes no summary for a window with a single event', async () => {
    const ip = '203.0.113.11';
    await request(httpServer(app)).post('/api/v1/e2e-probe/echo').set('X-Forwarded-For', ip).send({ name: 'pigeon' });
    await app.get(SecurityEventsService).flush(true);
    expect(await rejectedOrigins(ip)).toHaveLength(1);
  });
});
