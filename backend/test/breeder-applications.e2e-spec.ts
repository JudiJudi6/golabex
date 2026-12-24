import type { INestApplication } from '@nestjs/common';
import { accessCookie, adminWithMfa, Client, eventsOf, MailCatcher, type SessionCookies, signedInAs } from './auth-helpers.js';
import { createApp, errorOf } from './create-app.js';

const APPLICATION = {
  farmName: 'Loft Pod Lipami',
  registryNumber: 'PL-0123-45',
  region: 'Malopolska',
  motivation: 'Twenty years of breeding racing pigeons for long distance flights.',
};

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type Application = { id: string; status: string; decisionReason: string | null; applicant?: { id: string } };

describe('Breeder applications', () => {
  let app: INestApplication;
  let mails: MailCatcher;

  beforeEach(async () => {
    app = await createApp();
    mails = new MailCatcher(app);
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  const client = () => new Client(app);

  const submit = (session: SessionCookies, body: object = APPLICATION, from = client()) =>
    from.post('/account/breeder-application', body, accessCookie(session));

  async function applicant() {
    const buyer = await signedInAs(app, 'BUYER');
    const response = await submit(buyer.session);
    expect(response.status).toBe(201);
    return { ...buyer, application: (response.body as { application: Application }).application };
  }

  const approve = (admin: SessionCookies, id: string) =>
    client().post(`/admin/breeder-applications/${id}/approve`, undefined, accessCookie(admin));

  const reject = (admin: SessionCookies, id: string, reason = 'Registry number does not match the union records.') =>
    client().post(`/admin/breeder-applications/${id}/reject`, { reason }, accessCookie(admin));

  describe('user side', () => {
    it('VE33 lets a buyer submit one open application and read it back', async () => {
      const { id, session, application } = await applicant();
      expect(application).toMatchObject({ ...APPLICATION, status: 'PENDING', decisionReason: null });
      const read = await client().get('/account/breeder-application', accessCookie(session));
      expect(read.status).toBe(200);
      expect((read.body as { application: Application }).application.id).toBe(application.id);
      expect(await eventsOf(app, { userId: id, type: 'BREEDER_APPLICATION_SUBMITTED' })).toHaveLength(1);
      const second = await submit(session);
      expect(second.status).toBe(409);
      expect(errorOf(second).code).toBe('APPLICATION_OPEN');
    });

    it('VE33 answers a user without an application with null', async () => {
      const buyer = await signedInAs(app, 'BUYER');
      const read = await client().get('/account/breeder-application', accessCookie(buyer.session));
      expect(read.body).toStrictEqual({ application: null });
    });

    it('VE33 refuses applications from breeders and admins', async () => {
      const breeder = await signedInAs(app, 'BREEDER');
      const admin = await adminWithMfa(app);
      for (const session of [breeder.session, admin.session]) {
        const response = await submit(session);
        expect(response.status).toBe(403);
        expect(errorOf(response).code).toBe('FORBIDDEN');
      }
    });

    it.each([
      ['a short motivation', { ...APPLICATION, motivation: 'Too short to judge.' }],
      ['a control character in the farm name', { ...APPLICATION, farmName: 'Loft\u0000Name' }],
      ['a status field', { ...APPLICATION, status: 'APPROVED' }],
      ['a blank farm name (VX17)', { ...APPLICATION, farmName: ' '.repeat(10) }],
      ['a motivation of spaces and newlines (VX17)', { ...APPLICATION, motivation: ' \n'.repeat(20) }],
      ['a missing region', { farmName: APPLICATION.farmName, registryNumber: APPLICATION.registryNumber, motivation: APPLICATION.motivation }],
    ])('V04 rejects an application with %s', async (_label, body) => {
      const buyer = await signedInAs(app, 'BUYER');
      const response = await submit(buyer.session, body);
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
    });

    it('VE33 limits submissions to 5 per minute per IP', async () => {
      const buyer = await signedInAs(app, 'BUYER');
      const from = client();
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        expect((await submit(buyer.session, {}, from)).status).toBe(400);
      }
      expect((await submit(buyer.session, {}, from)).status).toBe(429);
    });
  });

  describe('admin side', () => {
    it('VE33 approval makes the applicant a breeder on the next request of the same session', async () => {
      const admin = await adminWithMfa(app);
      const buyer = await applicant();
      const response = await approve(admin.session, buyer.application.id);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ id: buyer.application.id, status: 'APPROVED', applicant: { id: buyer.id } });
      const me = await client().get('/auth/me', accessCookie(buyer.session));
      expect(me.body).toMatchObject({ role: 'BREEDER' });
      const events = await eventsOf(app, { userId: admin.id, type: 'ADMIN_ACTION' });
      expect(events.map((event) => event.details)).toEqual([
        { action: 'approve_application', applicationId: buyer.application.id, targetUserId: buyer.id },
      ]);
      const mail = (await mails.sent()).find((sent) => sent.to === buyer.email);
      expect(mail?.subject).toBe('Your breeder application was approved');
    });

    it('VE33 lets exactly one of two concurrent decisions win', async () => {
      const admin = await adminWithMfa(app);
      const buyer = await applicant();
      const responses = await Promise.all([approve(admin.session, buyer.application.id), reject(admin.session, buyer.application.id)]);
      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([200, 409]);
      const loser = responses.find((response) => response.status === 409);
      expect(loser === undefined ? '' : errorOf(loser).code).toBe('APPLICATION_NOT_PENDING');
      expect(await eventsOf(app, { userId: admin.id, type: 'ADMIN_ACTION' })).toHaveLength(1);
    });

    it('VE33 rejection keeps the buyer role, shows the reason and allows a new application', async () => {
      const admin = await adminWithMfa(app);
      const buyer = await applicant();
      const response = await reject(admin.session, buyer.application.id);
      expect(response.status).toBe(200);
      const read = await client().get('/account/breeder-application', accessCookie(buyer.session));
      expect((read.body as { application: Application }).application).toMatchObject({
        status: 'REJECTED',
        decisionReason: 'Registry number does not match the union records.',
      });
      expect((await client().get('/auth/me', accessCookie(buyer.session))).body).toMatchObject({ role: 'BUYER' });
      expect((await submit(buyer.session)).status).toBe(201);
      const again = await approve(admin.session, buyer.application.id);
      expect(again.status).toBe(409);
      expect(errorOf(again).code).toBe('APPLICATION_NOT_PENDING');
    });

    it.each(['four', 'x'.repeat(501), ' '.repeat(10), '\n\t'.repeat(5)])('VE33 VX17 rejects the decision reason %j', async (reason) => {
      const admin = await adminWithMfa(app);
      const buyer = await applicant();
      const response = await reject(admin.session, buyer.application.id, reason);
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
    });

    it('VE33 answers 400 for a malformed id and 404 for an unknown one', async () => {
      const admin = await adminWithMfa(app);
      const malformed = await approve(admin.session, 'not-a-uuid');
      expect(malformed.status).toBe(400);
      expect(errorOf(malformed).code).toBe('VALIDATION_FAILED');
      const unknown = await approve(admin.session, UNKNOWN_ID);
      expect(unknown.status).toBe(404);
      expect(errorOf(unknown).code).toBe('NOT_FOUND');
    });

    it('VE33 lists applications by status with a fixed page size', async () => {
      const admin = await adminWithMfa(app);
      const buyer = await applicant();
      const list = await client().get('/admin/breeder-applications?status=PENDING', accessCookie(admin.session));
      expect(list.status).toBe(200);
      expect(list.body).toMatchObject({ page: 1, pageSize: 20 });
      const ids = (list.body as { items: Application[] }).items.map((item) => item.id);
      expect(ids).toContain(buyer.application.id);
      for (const query of ['?status=OPEN', '?page=0']) {
        const bad = await client().get(`/admin/breeder-applications${query}`, accessCookie(admin.session));
        expect({ query, status: bad.status }).toEqual({ query, status: 400 });
      }
    });

    it('VE31 keeps the admin list closed to buyers and to admins without MFA', async () => {
      const buyer = await signedInAs(app, 'BUYER');
      const admin = await signedInAs(app, 'ADMIN');
      const asBuyer = await client().get('/admin/breeder-applications', accessCookie(buyer.session));
      expect(errorOf(asBuyer).code).toBe('FORBIDDEN');
      const asAdmin = await client().get('/admin/breeder-applications', accessCookie(admin.session));
      expect(errorOf(asAdmin).code).toBe('MFA_REQUIRED');
    });
  });
});
