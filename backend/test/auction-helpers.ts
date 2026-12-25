import { randomInt } from 'node:crypto';
import type { Prisma } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;

export async function createAuction(
  prisma: PrismaService,
  sellerId: string,
  overrides: Partial<Prisma.AuctionUncheckedCreateInput> = {},
): Promise<string> {
  const pigeon = await prisma.pigeon.create({
    data: {
      ownerId: sellerId,
      ringNumber: `PL-${String(randomInt(10_000)).padStart(4, '0')}-24-${randomInt(1_000_000)}`,
      breed: 'RACING_HOMER',
      sex: 'MALE',
      hatchYear: 2024,
    },
  });
  const auction = await prisma.auction.create({
    data: {
      pigeonId: pigeon.id,
      sellerId,
      title: 'Racing homer',
      description: 'Healthy and vaccinated.',
      startingPrice: 5_000,
      currentPrice: 5_000,
      durationHours: 72,
      status: 'ACTIVE',
      createdAt: new Date(Date.now() - 2 * HOUR_MS),
      endsAt: new Date(Date.now() + HOUR_MS),
      ...overrides,
    },
  });
  return auction.id;
}

export async function createAuctionWithLeader(
  prisma: PrismaService,
  sellerId: string,
  leaderId: string,
  amount: number,
  overrides: Partial<Prisma.AuctionUncheckedCreateInput> = {},
): Promise<string> {
  const id = await createAuction(prisma, sellerId, overrides);
  const bid = await prisma.bid.create({ data: { auctionId: id, bidderId: leaderId, amount } });
  await prisma.auction.update({
    where: { id },
    data: { currentPrice: amount, bidCount: 1, highestBidId: bid.id, highestBidderId: leaderId },
  });
  return id;
}

export async function createWonAuction(
  prisma: PrismaService,
  sellerId: string,
  winnerId: string,
  amount: number,
  payment: Partial<Prisma.PaymentUncheckedCreateInput> = {},
): Promise<{ auctionId: string; paymentId: string }> {
  const auctionId = await createAuctionWithLeader(prisma, sellerId, winnerId, amount, {
    status: 'AWAITING_PAYMENT',
    endsAt: new Date(Date.now() - MINUTE_MS),
  });
  await prisma.auction.update({ where: { id: auctionId }, data: { winnerId } });
  const created = await prisma.payment.create({
    data: { auctionId, buyerId: winnerId, amount, dueAt: new Date(Date.now() + 72 * HOUR_MS), ...payment },
  });
  return { auctionId, paymentId: created.id };
}
