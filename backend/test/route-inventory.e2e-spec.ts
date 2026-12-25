import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer, Reflector } from '@nestjs/core';
import request from 'supertest';
import { IS_PUBLIC } from '../src/common/auth/public.decorator.js';
import { SKIP_ORIGIN_CHECK } from '../src/common/auth/skip-origin-check.decorator.js';
import { ALLOW_WITHOUT_MFA, ALL_ROLES, ROLES } from '../src/common/auth/roles.decorator.js';
import { uniqueIp } from './auth-helpers.js';
import { createApp, errorOf, httpServer, TEST_ORIGIN, testConfig } from './create-app.js';

type Route = { method: string; path: string };
type DocumentedRoute = Route & { access: string };

type RouteMetadata = Route & { isPublic: boolean; roles: string[]; allowWithoutMfa: boolean; skipsOriginCheck: boolean };

const ROLES_BY_ACCESS: Record<string, readonly string[]> = {
  U: ALL_ROLES,
  B: ['BUYER', 'BREEDER'],
  H: ['BREEDER'],
  A: ['ADMIN'],
  BUYER: ['BUYER'],
};

const MFA_EXEMPT_ROUTES = [
  'GET /api/v1/auth/me',
  'POST /api/v1/auth/logout',
  'POST /api/v1/account/mfa/setup',
  'POST /api/v1/account/mfa/enable',
];

const STRIPE_WEBHOOK_ROUTE = 'POST /api/v1/payments/stripe/webhook';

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
  let sectionAccess: string | undefined;
  for (const line of lines) {
    if (line.startsWith('## ')) {
      sectionAccess = undefined;
    }
    const heading = /^## \d+\..*`(\/api\/v1[^`]*)`/.exec(line);
    if (heading !== null) {
      base = heading[1] ?? '';
      sectionAccess = /\(wszystkie: \*\*([A-Z])\*\*\)/.exec(line)?.[1];
      continue;
    }
    const row = /^\| (GET|POST|PUT|PATCH|DELETE) \| `([^`]+)` \| ([^|]+) \|/.exec(line);
    if (row !== null) {
      const path = row[2] ?? '';
      routes.push({
        method: row[1] ?? '',
        path: path.startsWith('/api/') ? path : `${base}${path === '/' ? '' : path}`,
        access: sectionAccess ?? (row[3] ?? '').trim(),
      });
    }
  }
  return routes;
}

function joinPath(...parts: string[]): string {
  return '/' + parts.flatMap((part) => part.split('/')).filter((part) => part !== '').join('/');
}

function routeMetadata(app: INestApplication): RouteMetadata[] {
  const reflector = new Reflector();
  const controllers = [...app.get(ModulesContainer).values()].flatMap((module) => [...module.controllers.values()]);
  return controllers.flatMap((wrapper) => {
    const controller = wrapper.metatype as (new (...args: never[]) => object) | null;
    if (controller === null) {
      return [];
    }
    const prototype = controller.prototype as Record<string, unknown>;
    return Object.getOwnPropertyNames(prototype).flatMap((name) => {
      const handler = prototype[name];
      if (name === 'constructor' || typeof handler !== 'function' || Reflect.getMetadata(PATH_METADATA, handler) === undefined) {
        return [];
      }
      const targets = [handler, controller];
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod;
      return [
        {
          method: RequestMethod[method],
          path: joinPath('api/v1', Reflect.getMetadata(PATH_METADATA, controller) as string, Reflect.getMetadata(PATH_METADATA, handler) as string),
          isPublic: reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) === true,
          roles: [...(reflector.getAllAndOverride<string[] | undefined>(ROLES, targets) ?? [])].sort(),
          allowWithoutMfa: reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_MFA, targets) === true,
          skipsOriginCheck: reflector.getAllAndOverride<boolean>(SKIP_ORIGIN_CHECK, targets) === true,
        },
      ];
    });
  });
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

  it('VX16 declares roles matching 06-rest-api.md on every non-public route', () => {
    const access = new Map(documentedRoutes().map((route) => [`${route.method} ${route.path}`, route.access]));
    const metadata = routeMetadata(app).filter((route) => route.path.startsWith('/api/v1/'));
    expect(metadata.map((route) => `${route.method} ${route.path}`).sort()).toEqual(apiRoutes().map((route) => `${route.method} ${route.path}`).sort());
    const mismatches = metadata.flatMap((route) => {
      const key = `${route.method} ${route.path}`;
      const documented = access.get(key) ?? '';
      if (documented.startsWith('P')) {
        return route.isPublic && route.roles.length === 0 ? [] : [{ key, documented, roles: route.roles }];
      }
      const token = /^`?([A-Z]+)/.exec(documented)?.[1] ?? '';
      const expected = [...(ROLES_BY_ACCESS[token] ?? [])].sort();
      return !route.isPublic && expected.length > 0 && JSON.stringify(route.roles) === JSON.stringify(expected)
        ? []
        : [{ key, documented, roles: route.roles }];
    });
    expect(mismatches).toEqual([]);
  });

  it('VX16 allows a session without MFA only on the four D34 routes', () => {
    const exempt = routeMetadata(app)
      .filter((route) => route.allowWithoutMfa)
      .map((route) => `${route.method} ${route.path}`)
      .sort();
    expect(exempt).toEqual([...MFA_EXEMPT_ROUTES].sort());
  });

  it('VX23 skips the Origin check only on the Stripe webhook', async () => {
    const exempt = routeMetadata(app).filter((route) => route.skipsOriginCheck);
    expect(exempt.map((route) => `${route.method} ${route.path}`)).toEqual([STRIPE_WEBHOOK_ROUTE]);
    const guarded = apiRoutes().filter((route) => route.method !== 'GET' && `${route.method} ${route.path}` !== STRIPE_WEBHOOK_ROUTE);
    expect(guarded.length).toBeGreaterThan(20);
    for (const route of guarded) {
      const response = await request(httpServer(app))
        [route.method.toLowerCase() as 'post'](route.path.replace(/:[a-zA-Z]+/g, '00000000-0000-4000-8000-000000000000'))
        .set('X-Forwarded-For', uniqueIp())
        .send({});
      expect({ route, status: response.status, code: errorOf(response).code }).toEqual({ route, status: 403, code: 'ORIGIN_REJECTED' });
    }
  });
});
