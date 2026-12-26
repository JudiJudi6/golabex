import { type ArgumentsHost, Logger } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function answerTo(exception: unknown) {
  const headers: Record<string, string> = {};
  const answer = { status: 0, body: {} as unknown, headers };
  const response = {
    hasHeader: (name: string) => name in headers,
    setHeader: (name: string, value: string) => (headers[name] = value),
    status: (status: number) => {
      answer.status = status;
      return { json: (body: unknown) => (answer.body = body) };
    },
  };
  const http = { getRequest: () => ({ id: 'req-1' }), getResponse: () => response };
  new AllExceptionsFilter().catch(exception, { switchToHttp: () => http } as unknown as ArgumentsHost);
  return answer;
}

describe('AllExceptionsFilter', () => {
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

  beforeEach(() => {
    warn.mockClear();
  });

  it.each([
    ['a transaction timeout', new Prisma.PrismaClientKnownRequestError('Transaction expired', { code: 'P2028', clientVersion: 'test' })],
    ['a deadlock', new Prisma.PrismaClientKnownRequestError('Deadlock', { code: 'P2034', clientVersion: 'test' })],
    ['an exhausted pool', new Error('timeout exceeded when trying to connect')],
  ])('VX20 answers 503 with Retry-After to %s on any route and logs the cause', (_name, exception) => {
    expect(answerTo(exception)).toEqual({
      status: 503,
      headers: { 'Retry-After': '5' },
      body: { error: { code: 'SERVICE_BUSY', message: 'Service is busy, try again shortly', requestId: 'req-1' } },
    });
    expect(warn).toHaveBeenCalledWith({ err: exception, requestId: 'req-1' }, 'Database busy');
  });
});
