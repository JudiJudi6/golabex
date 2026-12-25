import { ApiError } from '../common/errors/api-error.js';
import type { Prisma, UserStatus } from '../generated/prisma/client.js';
import { SELLER_BLOCKED_REASON } from './auctions.constants.js';

export async function lockActiveSeller(tx: Prisma.TransactionClient, sellerId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ status: UserStatus }[]>`
    SELECT status FROM users WHERE id = ${sellerId}::uuid FOR SHARE`;
  if (rows[0]?.status !== 'ACTIVE') {
    throw new ApiError('UNAUTHENTICATED');
  }
}

export async function blockSellerAuctions(tx: Prisma.TransactionClient, sellerId: string, actorId: string): Promise<number> {
  const blocked = await tx.auction.updateManyAndReturn({
    where: { sellerId, status: 'ACTIVE' },
    data: { status: 'BLOCKED', blockedReason: SELLER_BLOCKED_REASON },
    select: { id: true },
  });
  if (blocked.length > 0) {
    await tx.auctionRevision.createMany({
      data: blocked.map((auction) => ({
        auctionId: auction.id,
        actorId,
        changes: { blocked: { previousStatus: 'ACTIVE', reason: SELLER_BLOCKED_REASON } },
      })),
    });
  }
  return blocked.length;
}
