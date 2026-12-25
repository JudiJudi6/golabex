import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../common/auth/auth-user.js';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import type { PaymentStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { WonAuctionsQueryDto } from './payments.dto.js';

export type WonAuctionView = {
  auctionId: string;
  title: string;
  finalPrice: number;
  auctionBlocked: boolean;
  payment: { id: string; status: PaymentStatus; dueAt: Date; paidAt: Date | null };
};

@Injectable()
export class WonAuctionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, { status, page }: WonAuctionsQueryDto): Promise<Page<WonAuctionView>> {
    const where = { buyerId: user.id, status };
    const [total, payments] = await this.prisma.$transaction([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: { id: true, amount: true, status: true, dueAt: true, paidAt: true, auction: { select: { id: true, title: true, status: true } } },
        ...pageWindow(page),
      }),
    ]);
    return toPage(
      payments.map((payment) => ({
        auctionId: payment.auction.id,
        title: payment.auction.title,
        finalPrice: payment.amount,
        auctionBlocked: payment.auction.status === 'BLOCKED',
        payment: { id: payment.id, status: payment.status, dueAt: payment.dueAt, paidAt: payment.paidAt },
      })),
      page,
      total,
    );
  }
}
