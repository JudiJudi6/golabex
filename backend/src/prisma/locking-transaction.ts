import { LOCK_TIMEOUT } from '../common/database.constants.js';
import { ApiError } from '../common/errors/api-error.js';
import { isDatabaseBusy, isDeadlock } from '../common/errors/database-errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from './prisma.service.js';

export async function lockingTransaction<T>(
  prisma: PrismaService,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  retryDeadlock = true,
): Promise<T> {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('lock_timeout', ${LOCK_TIMEOUT}, true)`;
      return work(tx);
    });
  } catch (error) {
    if (isDeadlock(error) && retryDeadlock) {
      return lockingTransaction(prisma, work, false);
    }
    if (isDeadlock(error) || isDatabaseBusy(error)) {
      throw new ApiError('SERVICE_BUSY');
    }
    throw error;
  }
}
