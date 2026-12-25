import type { IncomingMessage } from 'node:http';
import { clientIpOf } from './client-ip.js';

const requestWith = (header: string | string[] | undefined) =>
  ({ headers: { 'x-forwarded-for': header }, socket: { remoteAddress: '172.18.0.5' } }) as unknown as IncomingMessage;

describe('clientIpOf', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['198.51.100.1, 203.0.113.7', '203.0.113.7'],
    [['198.51.100.1', '203.0.113.7'], '203.0.113.7'],
    [undefined, '172.18.0.5'],
    ['', '172.18.0.5'],
  ])('VX10 reads %j as the address added by the trusted proxy', (header, expected) => {
    expect(clientIpOf(requestWith(header))).toBe(expected);
  });
});
