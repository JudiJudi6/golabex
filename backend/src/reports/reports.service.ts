import { Injectable } from '@nestjs/common';
import { AuctionModerationService } from '../auctions/auction-moderation.service.js';
import { canViewAuction } from '../auctions/can-view-auction.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import type { RequestContext } from '../common/http/request-context.js';
import { type AuctionStatus, Prisma, type ReportReason, type ReportStatus } from '../generated/prisma/client.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import type { CreateReportDto, ReportsQueryDto, ResolveReportDto } from './reports.dto.js';

export type CreatedReportView = { id: string; status: ReportStatus; createdAt: Date };

type Person = { id: string; displayName: string };

export type AdminReportView = {
  id: string;
  createdAt: Date;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  resolutionNote: string | null;
  auction: { id: string; title: string; status: AuctionStatus };
  reporter: Person;
  resolvedBy: Person | null;
};

const PERSON_SELECT = { select: { id: true, displayName: true } } as const;

const ADMIN_REPORT_SELECT = {
  id: true,
  createdAt: true,
  reason: true,
  details: true,
  status: true,
  resolutionNote: true,
  auction: { select: { id: true, title: true, status: true } },
  reporter: PERSON_SELECT,
  resolvedBy: PERSON_SELECT,
} as const satisfies Prisma.ReportSelect;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly moderation: AuctionModerationService,
  ) {}

  async create(user: AuthUser, auctionId: string, { reason, details }: CreateReportDto): Promise<CreatedReportView> {
    try {
      return await lockingTransaction(this.prisma, async (tx) => {
        const [auction] = await tx.$queryRaw<{ status: AuctionStatus; sellerId: string }[]>`
          SELECT status, seller_id AS "sellerId" FROM auctions WHERE id = ${auctionId}::uuid FOR SHARE`;
        if (auction === undefined || !canViewAuction(auction, user)) {
          throw new ApiError('NOT_FOUND');
        }
        if (auction.sellerId === user.id) {
          throw new ApiError('OWN_AUCTION');
        }
        return tx.report.create({
          data: { auctionId, reporterId: user.id, reason, details },
          select: { id: true, status: true, createdAt: true },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiError('REPORT_OPEN');
      }
      throw error;
    }
  }

  async list({ status, page }: ReportsQueryDto): Promise<Page<AdminReportView>> {
    const where = { status };
    const [total, reports] = await this.prisma.$transaction([
      this.prisma.report.count({ where }),
      this.prisma.report.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: ADMIN_REPORT_SELECT,
        ...pageWindow(page),
      }),
    ]);
    return toPage(reports, page, total);
  }

  async resolve(admin: AuthUser, reportId: string, { action, note }: ResolveReportDto, context: RequestContext): Promise<AdminReportView> {
    const blocked = await lockingTransaction(this.prisma, async (tx) => {
      const report = await tx.report.findUnique({ where: { id: reportId }, select: { auctionId: true } });
      if (report === null) {
        throw new ApiError('NOT_FOUND');
      }
      const { auctionId } = report;
      await tx.$queryRaw`SELECT id FROM auctions WHERE id = ${auctionId}::uuid FOR UPDATE`;
      const resolved = await tx.report.updateMany({
        where: { id: reportId, status: 'OPEN' },
        data: { status: action === 'DISMISS' ? 'DISMISSED' : 'ACTION_TAKEN', resolvedById: admin.id, resolutionNote: note },
      });
      if (resolved.count === 0) {
        throw new ApiError('REPORT_NOT_OPEN');
      }
      await this.events.record(
        {
          type: 'ADMIN_ACTION',
          severity: 'INFO',
          userId: admin.id,
          context,
          details: { action: 'resolve_report', reportId, auctionId, resolution: action, note },
        },
        tx,
      );
      return action === 'BLOCK_AUCTION' ? this.moderation.blockWithin(tx, auctionId, { admin, reason: note, context }) : null;
    });
    if (blocked !== null) {
      this.moderation.announce([blocked], note);
    }
    return this.prisma.report.findUniqueOrThrow({ where: { id: reportId }, select: ADMIN_REPORT_SELECT });
  }
}
