import { Prisma } from '../../generated/prisma/client.js';
import { isDatabaseBusy, isDeadlock } from './database-errors.js';

function prismaError(code: string, originalCode?: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('query failed', {
    code,
    clientVersion: 'test',
    meta: originalCode === undefined ? {} : { driverAdapterError: { cause: { originalCode } } },
  });
}

describe('database error classification', () => {
  it.each([
    ['lock timeout', prismaError('P2010', '55P03')],
    ['transaction timeout or no free slot', prismaError('P2028')],
    ['no free connection in the pool', new Error('timeout exceeded when trying to connect')],
  ])('VX20 treats %s as a busy database', (_name, error) => {
    expect(isDatabaseBusy(error)).toBe(true);
    expect(isDeadlock(error)).toBe(false);
  });

  it.each([
    ['raw query deadlock', prismaError('P2010', '40P01')],
    ['client query deadlock', prismaError('P2034')],
  ])('VX20 recognises %s', (_name, error) => {
    expect(isDeadlock(error)).toBe(true);
    expect(isDatabaseBusy(error)).toBe(false);
  });

  it.each([
    ['unique violation', prismaError('P2002')],
    ['other raw query failure', prismaError('P2010', '23514')],
    ['unrelated error', new Error('boom')],
    ['non-error', 'timeout exceeded when trying to connect'],
  ])('VX20 does not hide %s behind a retry answer', (_name, error) => {
    expect(isDatabaseBusy(error)).toBe(false);
    expect(isDeadlock(error)).toBe(false);
  });
});
