import type { Prisma, UserStatus } from '../../generated/prisma/client.js';
import { ApiError } from '../errors/api-error.js';

export async function lockActiveAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ status: UserStatus }[]>`
    SELECT status FROM users WHERE id = ${userId}::uuid FOR SHARE`;
  if (rows[0]?.status !== 'ACTIVE') {
    throw new ApiError('UNAUTHENTICATED');
  }
}
