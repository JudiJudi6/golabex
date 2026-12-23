import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, errorOf, httpServer, TEST_ORIGIN, testConfig } from './create-app.js';

type Route = { method: string; path: string };
type DocumentedRoute = Route & { access: string };

type Layer = { route?: { path: string; methods: Record<string, boolean> } };

function codeRoutes(app: INestApplication): Route[] {
  const express = app.getHttpAdapter().getInstance() as { router: { stack: Layer[] } };
  return express.router.stack.flatMap((layer) =>
    layer.route === undefined
      ? []
      : Object.keys(layer.route.methods).map((method) => ({ method: method.toUpperCase(), path: layer.route?.path ?? '' })),
  );
}

function documentedRoutes(): DocumentedRoute[] {
  const lines = readFileSync(join(__dirname, '../../docs/06-rest-api.md'), 'utf8').split('\n');
  const routes: DocumentedRoute[] = [];
  let base = '';
  for (const line of lines) {
    const heading = /^## \d+\..*`(\/api\/v1[^`]*)`/.exec(line);
    if (heading !== null) {
      base = heading[1] ?? '';
      continue;
    }
    const row = /^\| (GET|POST|PUT|PATCH|DELETE) \| `([^`]+)` \| ([^|]+) \|/.exec(line);
    if (row !== null) {
      const path = row[2] ?? '';
      routes.push({
        method: row[1] ?? '',
        path: path.startsWith('/api/') ? path : `${base}${path === '/' ? '' : path}`,
        access: (row[3] ?? '').trim(),
      });
    }
  }
  return routes;
}

describe('Route inventory', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp(testConfig(), []);
  });

  afterAll(async () => {
    await app.close();
  });

  const apiRoutes = () => codeRoutes(app).filter((route) => route.path.startsWith('/api/v1/'));

  it('D14 documents every API route in 06-rest-api.md', () => {
    const documented = new Set(documentedRoutes().map((route) => `${route.method} ${route.path}`));
    const undocumented = apiRoutes()
      .map((route) => `${route.method} ${route.path}`)
      .filter((route) => !documented.has(route));
    expect(apiRoutes().length).toBeGreaterThan(5);
    expect(undocumented).toEqual([]);
  });

  it('D14 answers 401 without a session on every route not documented as public', async () => {
    const access = new Map(documentedRoutes().map((route) => [`${route.method} ${route.path}`, route.access]));
    const protectedRoutes = apiRoutes().filter((route) => !(access.get(`${route.method} ${route.path}`) ?? '').startsWith('P'));
    expect(protectedRoutes.length).toBeGreaterThan(0);
    for (const route of protectedRoutes) {
      const response = await request(httpServer(app))
        [route.method.toLowerCase() as 'get' | 'post']('/' + route.path.replace(/^\//, '').replace(/:[a-zA-Z]+/g, '00000000-0000-4000-8000-000000000000'))
        .set('Origin', TEST_ORIGIN)
        .send({});
      expect({ route, status: response.status, code: errorOf(response).code }).toEqual({
        route,
        status: 401,
        code: 'UNAUTHENTICATED',
      });
    }
  });
});
