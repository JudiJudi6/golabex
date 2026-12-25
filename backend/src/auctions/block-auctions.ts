import type { AuctionStatus, Prisma } from '../generated/prisma/client.js';
import { SELLER_BLOCKED_REASON } from './auctions.constants.js';

export type BlockedAuction = { id: string; previousStatus: AuctionStatus };

export type BlockOrder = { actorId: string; reason: string };

export async function blockLockedAuctions(
  tx: Prisma.TransactionClient,
  auctions: BlockedAuction[],
  { actorId, reason }: BlockOrder,
): Promise<{ closedReports: number }> {
  const ids = auctions.map(({ id }) => id);
  await tx.auction.updateMany({ where: { id: { in: ids } }, data: { status: 'BLOCKED', blockedReason: reason } });
  await tx.auctionRevision.createMany({
    data: auctions.map(({ id, previousStatus }) => ({ auctionId: id, actorId, changes: { blocked: { previousStatus, reason } } })),
  });
  const closed = await tx.report.updateMany({
    where: { auctionId: { in: ids }, status: 'OPEN' },
    data: { status: 'ACTION_TAKEN', resolvedById: actorId, resolutionNote: reason },
  });
  return { closedReports: closed.count };
}

export async function blockSellerAuctions(tx: Prisma.TransactionClient, sellerId: string, actorId: string): Promise<BlockedAuction[]> {
  const auctions = await tx.$queryRaw<BlockedAuction[]>`
    SELECT id, status AS "previousStatus" FROM auctions
    WHERE seller_id = ${sellerId}::uuid AND status IN ('ACTIVE', 'AWAITING_PAYMENT')
    ORDER BY id
    FOR UPDATE`;
  await blockLockedAuctions(tx, auctions, { actorId, reason: SELLER_BLOCKED_REASON });
  return auctions;
}
