import { ApiError } from '../common/errors/api-error.js';
import type { AuctionStatus, Prisma } from '../generated/prisma/client.js';

export type EditableAuction = { status: AuctionStatus; title: string; description: string };

export async function lockEditableAuction(
  tx: Prisma.TransactionClient,
  auctionId: string,
  sellerId: string,
): Promise<EditableAuction> {
  const rows = await tx.$queryRaw<(EditableAuction & { bid_count: number; ended: boolean })[]>`
    SELECT status, title, description, bid_count, (ends_at IS NOT NULL AND ends_at <= clock_timestamp()) AS ended
    FROM auctions
    WHERE id = ${auctionId}::uuid AND seller_id = ${sellerId}::uuid
    FOR UPDATE`;
  const auction = rows[0];
  if (auction === undefined) {
    throw new ApiError('NOT_FOUND');
  }
  if (auction.status !== 'DRAFT') {
    if (auction.status !== 'ACTIVE') {
      throw new ApiError('AUCTION_NOT_ACTIVE');
    }
    if (auction.bid_count > 0) {
      throw new ApiError('AUCTION_HAS_BIDS');
    }
    if (auction.ended) {
      throw new ApiError('AUCTION_ENDED');
    }
  }
  return { status: auction.status, title: auction.title, description: auction.description };
}
