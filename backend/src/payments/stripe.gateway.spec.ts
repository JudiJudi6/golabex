import { ApiError } from '../common/errors/api-error.js';
import type { AppConfig } from '../config/app-config.js';
import { type CheckoutRequest, StripeGateway } from './stripe.gateway.js';

const REQUEST: CheckoutRequest = {
  attemptId: 'attempt-1',
  paymentId: 'payment-1',
  auctionId: 'auction-1',
  amount: 12_345,
  ringNumber: 'PL-0420-24-1',
  expiresAt: new Date('2026-12-25T12:00:00.900Z'),
};

type StripeCall = { url: string; method: string; headers: Record<string, string>; body: URLSearchParams };

describe('StripeGateway', () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  let gateway: StripeGateway;

  beforeEach(() => {
    fetchMock.mockReset();
    gateway = new StripeGateway({
      appOrigin: 'http://localhost:8080',
      stripe: { secretKey: `sk_test_${'k'.repeat(24)}`, webhookSecret: `whsec_${'w'.repeat(24)}` },
    } as AppConfig);
    jest.spyOn(gateway['logger'], 'warn').mockReturnValue(undefined);
  });

  afterAll(() => {
    fetchMock.mockRestore();
  });

  const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  const calls = (): StripeCall[] =>
    fetchMock.mock.calls.map(([url, init]) => ({
      url: url as string,
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(new Headers(init?.headers)),
      body: new URLSearchParams(typeof init?.body === 'string' ? init.body : ''),
    }));

  it('P15 VE09 sends the stored amount in PLN, cards only, and a key derived from the attempt', async () => {
    fetchMock.mockResolvedValue(answer(200, { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }));
    expect(await gateway.createSession(REQUEST)).toEqual({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' });
    const [call] = calls();
    expect(call).toMatchObject({ url: 'https://api.stripe.com/v1/checkout/sessions', method: 'POST' });
    expect(call?.headers['idempotency-key']).toBe('checkout-attempt-1');
    expect(call?.headers['stripe-version']).toBe('2026-12-16.endive');
    expect(Object.fromEntries(call?.body ?? [])).toEqual({
      mode: 'payment',
      'allowed_payment_method_types[0]': 'card',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'pln',
      'line_items[0][price_data][unit_amount]': '12345',
      'line_items[0][price_data][product_data][name]': 'GolabEx auction: PL-0420-24-1',
      client_reference_id: 'payment-1',
      'metadata[paymentId]': 'payment-1',
      'metadata[auctionId]': 'auction-1',
      'metadata[attemptId]': 'attempt-1',
      success_url: 'http://localhost:8080/account/won?paid=auction-1',
      cancel_url: 'http://localhost:8080/auctions/auction-1?checkout=cancelled',
      expires_at: '1798200000',
    });
  });

  it('VE09 answers 503 after a network failure and repeats the identical request with the same key', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(gateway.createSession(REQUEST)).rejects.toEqual(new ApiError('PAYMENT_PROVIDER_UNAVAILABLE'));
    fetchMock.mockResolvedValue(answer(200, { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }));
    await gateway.createSession(REQUEST);
    const sent = calls().map((call) => ({ key: call.headers['idempotency-key'], body: call.body.toString() }));
    expect(sent.length).toBeGreaterThan(2);
    expect(new Set(sent.map((call) => JSON.stringify(call))).size).toBe(1);
  });

  it.each([400, 401, 409, 500])('VE09 maps a %i answer to PAYMENT_PROVIDER_UNAVAILABLE without leaking the provider message', async (status) => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(status, { error: { type: 'api_error', message: 'internal detail' } })));
    const failure = await gateway.createSession(REQUEST).catch((error: unknown) => error);
    expect(failure).toEqual(new ApiError('PAYMENT_PROVIDER_UNAVAILABLE'));
    expect(JSON.stringify(failure)).not.toContain('internal detail');
  });

  it('VE23 reports an open session as expired after the call', async () => {
    fetchMock.mockResolvedValue(answer(200, { id: 'cs_1', status: 'expired' }));
    expect(await gateway.expireSession('cs_1')).toBe('expired');
    expect(calls()[0]?.url).toBe('https://api.stripe.com/v1/checkout/sessions/cs_1/expire');
  });

  it.each([
    ['complete', 'complete'],
    ['expired', 'expired'],
    ['open', 'unavailable'],
  ])('VE23 reads the state of a session that cannot be expired: %s', async (status, expected) => {
    fetchMock
      .mockResolvedValueOnce(answer(400, { error: { type: 'invalid_request_error', message: 'not open' } }))
      .mockResolvedValueOnce(answer(200, { id: 'cs_1', status }));
    expect(await gateway.expireSession('cs_1')).toBe(expected);
  });

  it('VE37 reports an unreachable provider instead of guessing', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await gateway.expireSession('cs_1')).toBe('unavailable');
  });
});
