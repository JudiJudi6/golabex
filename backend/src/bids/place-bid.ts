import { canViewAuction } from '../auctions/can-view-auction.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { lockActiveAccount } from '../common/auth/lock-active-account.js';
import type { AuctionStatus, Prisma } from '../generated/prisma/client.js';
import { extendedEnd, MAX_BID_AMOUNT, maxAllowedBid, minNextBid } from './bid-rules.js';
import { bidderAliasOf } from './bidder-aliases.js';
import { BID_LOCK_TIMEOUT } from './bids.constants.js';

export type BidRejection =
  | { code: 'NOT_FOUND' | 'AUCTION_NOT_ACTIVE' | 'AUCTION_ENDED' | 'OWN_AUCTION' | 'ALREADY_LEADING' }
  | { code: 'BID_TOO_LOW'; details: { minNextBid: number } }
  | { code: 'BID_TOO_HIGH'; details: { maxBid: number } };

export type AcceptedBid = {
  id: string;
  auctionId: string;
  auctionTitle: string;
  sellerId: string;
  previousLeaderId: string | null;
  amount: number;
  bidCount: number;
  bidderAlias: string;
  minNextBid: number | null;
  endsAt: Date;
  createdAt: Date;
};

export type BidOutcome = { accepted: AcceptedBid } | { rejected: BidRejection };

type LockedAuction = {
  title: string;
  sellerId: string;
  status: AuctionStatus;
  startingPrice: number;
  currentPrice: number;
  bidCount: number;
  endsAt: Date | null;
  highestBidderId: string | null;
};

export class AuctionEndedDuringBid extends Error {}

function rejectionOf(auction: LockedAuction | undefined, user: AuthUser, amount: number, now: Date): BidRejection | null {
  if (auction === undefined || !canViewAuction(auction, user)) {
    return { code: 'NOT_FOUND' };
  }
  if (auction.status !== 'ACTIVE') {
    return { code: 'AUCTION_NOT_ACTIVE' };
  }
  if (auction.endsAt === null || now >= auction.endsAt) {
    return { code: 'AUCTION_ENDED' };
  }
  if (auction.sellerId === user.id) {
    return { code: 'OWN_AUCTION' };
  }
  if (auction.highestBidderId === user.id) {
    return { code: 'ALREADY_LEADING' };
  }
  const minimum = minNextBid(auction);
  if (minimum === null) {
    return { code: 'BID_TOO_HIGH', details: { maxBid: MAX_BID_AMOUNT } };
  }
  if (amount < minimum) {
    return { code: 'BID_TOO_LOW', details: { minNextBid: minimum } };
  }
  const maxBid = maxAllowedBid(auction.currentPrice);
  return amount > maxBid ? { code: 'BID_TOO_HIGH', details: { maxBid } } : null;
}

export async function placeBid(
  tx: Prisma.TransactionClient,
  user: AuthUser,
  bid: { auctionId: string; amount: number; ip: string | null },
): Promise<BidOutcome> {
  const { auctionId, amount, ip } = bid;
  await tx.$queryRaw`SELECT set_config('lock_timeout', ${BID_LOCK_TIMEOUT}, true)`;
  await lockActiveAccount(tx, user.id);
  const locked = await tx.$queryRaw<LockedAuction[]>`
    SELECT title, seller_id AS "sellerId", status, starting_price AS "startingPrice", current_price AS "currentPrice",
           bid_count AS "bidCount", ends_at AS "endsAt", highest_bidder_id AS "highestBidderId"
    FROM auctions
    WHERE id = ${auctionId}::uuid
    FOR UPDATE`;
  const clock = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  const auction = locked[0];
  const now = clock[0]?.now;
  if (now === undefined) {
    throw new Error('The database returned no time');
  }
  const rejected = rejectionOf(auction, user, amount, now);
  if (rejected !== null || auction === undefined || auction.endsAt === null) {
    return { rejected: rejected ?? { code: 'NOT_FOUND' } };
  }
  const created = await tx.bid.create({ data: { auctionId, bidderId: user.id, amount, ip, createdAt: now }, select: { id: true } });
  const endsAt = extendedEnd(auction.endsAt, now);
  const updated = await tx.$executeRaw`
    UPDATE auctions
    SET current_price = ${amount}, highest_bid_id = ${created.id}::uuid, highest_bidder_id = ${user.id}::uuid,
        bid_count = bid_count + 1, ends_at = ${endsAt}
    WHERE id = ${auctionId}::uuid AND status = 'ACTIVE' AND ends_at > clock_timestamp()`;
  if (updated === 0) {
    throw new AuctionEndedDuringBid();
  }
  const bidCount = auction.bidCount + 1;
  const bidderAlias = await bidderAliasOf(tx, auctionId, user.id);
  if (bidderAlias === null) {
    throw new Error('The placed bid has no alias');
  }
  return {
    accepted: {
      id: created.id,
      auctionId,
      auctionTitle: auction.title,
      sellerId: auction.sellerId,
      previousLeaderId: auction.highestBidderId,
      amount,
      bidCount,
      bidderAlias,
      minNextBid: minNextBid({ ...auction, currentPrice: amount, bidCount }),
      endsAt,
      createdAt: now,
    },
  };
}
