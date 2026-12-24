import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { generate } from 'otplib';
import request, { type Response } from 'supertest';
import { PasswordsService } from '../src/auth/passwords.service.js';
import { AfterCommit } from '../src/common/after-commit.js';
import type { UserRole, UserStatus } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { httpServer, TEST_ORIGIN } from './create-app.js';

export const STRONG_PASSWORD = 'blue racing pigeon over Krakow';

const IPV4_HOST_SPACE = 2 ** 24;
let ipCounter = randomInt(IPV4_HOST_SPACE);

export function uniqueIp(): string {
  ipCounter = (ipCounter + 1) % IPV4_HOST_SPACE;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
}

export function uniqueEmail(): string {
  return `user-${randomUUID()}@example.com`;
}

export type Cookie = { value: string; attributes: string };

export function cookiesOf(response: Response): Map<string, Cookie> {
  const header = response.headers['set-cookie'] as unknown;
  const lines = Array.isArray(header) ? (header as string[]) : [];
  return new Map(
    lines.map((line) => {
      const [pair = '', ...rest] = line.split('; ');
      const separator = pair.indexOf('=');
      return [pair.slice(0, separator), { value: pair.slice(separator + 1), attributes: rest.join('; ') }];
    }),
  );
}

export function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

export class Client {
  constructor(
    private readonly app: INestApplication,
    readonly ip: string = uniqueIp(),
  ) {}

  post(path: string, body?: object, cookies: Record<string, string> = {}) {
    const call = request(httpServer(this.app))
      .post(`/api/v1${path}`)
      .set('Origin', TEST_ORIGIN)
      .set('X-Forwarded-For', this.ip)
      .set('Cookie', cookieHeader(cookies));
    return body === undefined ? call : call.send(body);
  }

  patch(path: string, body: object, cookies: Record<string, string> = {}) {
    return request(httpServer(this.app))
      .patch(`/api/v1${path}`)
      .set('Origin', TEST_ORIGIN)
      .set('X-Forwarded-For', this.ip)
      .set('Cookie', cookieHeader(cookies))
      .send(body);
  }

  get(path: string, cookies: Record<string, string> = {}) {
    return request(httpServer(this.app))
      .get(`/api/v1${path}`)
      .set('X-Forwarded-For', this.ip)
      .set('Cookie', cookieHeader(cookies));
  }
}

export type SessionCookies = { access: string; refresh: string };

export async function login(app: INestApplication, email: string, password = STRONG_PASSWORD): Promise<SessionCookies> {
  const response = await new Client(app).post('/auth/login', { email, password });
  if (response.status !== 200 || (response.body as { mfaRequired?: boolean }).mfaRequired !== false) {
    throw new Error(`Login did not create a session (status ${response.status})`);
  }
  return sessionCookiesOf(response);
}

export function sessionCookiesOf(response: Response): SessionCookies {
  const cookies = cookiesOf(response);
  return { access: cookies.get('__Host-gx_access')?.value ?? '', refresh: cookies.get('__Secure-gx_refresh')?.value ?? '' };
}

export function accessCookie(session: SessionCookies): Record<string, string> {
  return { '__Host-gx_access': session.access };
}

export function refreshCookie(token: string): Record<string, string> {
  return { '__Secure-gx_refresh': token };
}

export async function createUser(
  app: INestApplication,
  status: UserStatus = 'ACTIVE',
  password = STRONG_PASSWORD,
): Promise<{ id: string; email: string }> {
  const passwordHash = await app.get(PasswordsService).hash(password);
  return app.get(PrismaService).user.create({
    data: { email: uniqueEmail(), displayName: 'Test Breeder', passwordHash, status },
    select: { id: true, email: true },
  });
}

export type SentMail = { to: string; subject: string; text: string };

export class MailCatcher {
  readonly fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() => Promise.resolve(new globalThis.Response(null, { status: 200 })));

  constructor(private readonly app: INestApplication) {}

  async sent(): Promise<SentMail[]> {
    await this.app.get(AfterCommit).drain();
    return this.fetchMock.mock.calls.map(([, init]) => {
      const body = JSON.parse((init as RequestInit).body as string) as {
        To: { Email: string }[];
        Subject: string;
        Text: string;
      };
      return { to: body.To[0]?.Email ?? '', subject: body.Subject, text: body.Text };
    });
  }

  async tokenFor(email: string): Promise<string> {
    const mails = (await this.sent()).filter((mail) => mail.to === email);
    const token = /#token=([A-Za-z0-9_-]{43})/.exec(mails.at(-1)?.text ?? '')?.[1];
    if (token === undefined) {
      throw new Error(`No token mailed to ${email}`);
    }
    return token;
  }
}

export function eventsOf(app: INestApplication, where: { userId?: string; ip?: string; type?: string }) {
  return app.get(PrismaService).securityEvent.findMany({ where, orderBy: { createdAt: 'asc' } });
}

export async function enableMfa(app: INestApplication, session: SessionCookies): Promise<Response> {
  const client = new Client(app);
  const setup = await client.post('/account/mfa/setup', { currentPassword: STRONG_PASSWORD }, accessCookie(session));
  const secret = (setup.body as { secret: string }).secret;
  return client.post('/account/mfa/enable', { currentPassword: STRONG_PASSWORD, code: await generate({ secret }) }, accessCookie(session));
}

export async function signedInAs(app: INestApplication, role: UserRole): Promise<{ id: string; email: string; session: SessionCookies }> {
  const user = await createUser(app);
  await app.get(PrismaService).user.update({ where: { id: user.id }, data: { role } });
  return { ...user, session: await login(app, user.email) };
}

export async function adminWithMfa(app: INestApplication): Promise<{ id: string; email: string; session: SessionCookies }> {
  const admin = await signedInAs(app, 'ADMIN');
  const enabled = await enableMfa(app, admin.session);
  if (enabled.status !== 200) {
    throw new Error(`MFA enable failed (status ${enabled.status})`);
  }
  return admin;
}
