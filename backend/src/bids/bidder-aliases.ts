import type { Prisma } from '../generated/prisma/client.js';

type BidReader = Pick<Prisma.TransactionClient, '$queryRaw'>;

export async function bidderAliases(db: BidReader, auctionId: string): Promise<ReadonlyMap<string, string>> {
  const rows = await db.$queryRaw<{ bidder_id: string }[]>`
    SELECT bidder_id FROM bids WHERE auction_id = ${auctionId}::uuid GROUP BY bidder_id ORDER BY min(amount)`;
  return new Map(rows.map((row, index) => [row.bidder_id, `Bidder ${index + 1}`]));
}

export async function bidderAliasOf(db: BidReader, auctionId: string, bidderId: string): Promise<string | null> {
  return (await bidderAliases(db, auctionId)).get(bidderId) ?? null;
}
