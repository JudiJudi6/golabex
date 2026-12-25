import { Prisma } from '../../generated/prisma/client.js';

const TRANSACTION_API_ERROR = 'P2028';
const WRITE_CONFLICT_OR_DEADLOCK = 'P2034';
const POSTGRES_LOCK_NOT_AVAILABLE = '55P03';
const POSTGRES_DEADLOCK_DETECTED = '40P01';
const POOL_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect';

function postgresCode(error: Prisma.PrismaClientKnownRequestError): string | undefined {
  const adapterError = error.meta?.['driverAdapterError'] as { cause?: { originalCode?: string } } | undefined;
  return adapterError?.cause?.originalCode;
}

export function isDeadlock(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === WRITE_CONFLICT_OR_DEADLOCK || postgresCode(error) === POSTGRES_DEADLOCK_DETECTED)
  );
}

export function isDatabaseBusy(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === TRANSACTION_API_ERROR || postgresCode(error) === POSTGRES_LOCK_NOT_AVAILABLE;
  }
  return error instanceof Error && error.message === POOL_TIMEOUT_MESSAGE;
}
