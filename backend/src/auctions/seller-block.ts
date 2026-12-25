import type { Prisma } from '../generated/prisma/client.js';
import { SELLER_BLOCKED_REASON } from './auctions.constants.js';

export async function blockSellerAuctions(tx: Prisma.TransactionClient, sellerId: string, actorId: string): Promise<string[]> {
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
  return blocked.map((auction) => auction.id);
}
