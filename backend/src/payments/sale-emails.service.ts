import { Injectable } from '@nestjs/common';
import type { UserStatus } from '../generated/prisma/client.js';
import { type MailMessage, MailService } from '../mail/mail.service.js';
import type { MailTemplateName } from '../mail/mail.templates.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Recipient = { email: string; status: UserStatus };

const RECIPIENT_SELECT = { email: true, status: true } as const;

const SALE_SELECT = {
  title: true,
  seller: { select: RECIPIENT_SELECT },
  payment: { select: { amount: true, dueAt: true, buyer: { select: RECIPIENT_SELECT } } },
} as const;

@Injectable()
export class SaleEmailsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async auctionClosed(auctionId: string): Promise<void> {
    const { title, seller, payment } = await this.prisma.auction.findUniqueOrThrow({ where: { id: auctionId }, select: SALE_SELECT });
    if (payment === null) {
      await this.send(seller, 'auction-ended-no-bids', { auctionTitle: title });
      return;
    }
    const { amount, dueAt, buyer } = payment;
    await Promise.all([
      this.send(buyer, 'auction-won', { auctionTitle: title, amount, dueAt }),
      this.send(seller, 'auction-sold', { auctionTitle: title, amount, dueAt }),
    ]);
  }

  async paymentConfirmed(auctionId: string): Promise<void> {
    const { title, seller, payment } = await this.prisma.auction.findUniqueOrThrow({ where: { id: auctionId }, select: SALE_SELECT });
    if (payment === null) {
      return;
    }
    const { amount, buyer } = payment;
    await Promise.all([
      this.send(buyer, 'payment-confirmed', { auctionTitle: title, amount, recipient: 'buyer' }),
      this.send(seller, 'payment-confirmed', { auctionTitle: title, amount, recipient: 'seller' }),
    ]);
  }

  private async send<K extends MailTemplateName>(recipient: Recipient, template: K, data: MailMessage<K>['data']): Promise<void> {
    if (recipient.status === 'ACTIVE') {
      await this.mail.send({ to: recipient.email, template, data });
    }
  }
}
