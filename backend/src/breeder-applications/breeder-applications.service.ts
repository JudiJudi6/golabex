import { Injectable } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import type { RequestContext } from '../common/http/request-context.js';
import { type ApplicationStatus, Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import type { ApplicationsQueryDto, BreederApplicationDto } from './breeder-applications.dto.js';

export type ApplicationView = {
  id: string;
  farmName: string;
  registryNumber: string;
  region: string;
  motivation: string;
  status: ApplicationStatus;
  decisionReason: string | null;
  createdAt: Date;
};

export type AdminApplicationView = ApplicationView & { applicant: { id: string; email: string; displayName: string } };

const APPLICATION_SELECT = {
  id: true,
  farmName: true,
  registryNumber: true,
  region: true,
  motivation: true,
  status: true,
  decisionReason: true,
  createdAt: true,
} as const;

const ADMIN_APPLICATION_SELECT = {
  ...APPLICATION_SELECT,
  user: { select: { id: true, email: true, displayName: true } },
} as const;

type Decision = { approve: true } | { approve: false; reason: string };

@Injectable()
export class BreederApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
  ) {}

  async submit(user: AuthUser, dto: BreederApplicationDto, context: RequestContext): Promise<ApplicationView> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const application = await tx.breederApplication.create({
          data: {
            userId: user.id,
            farmName: dto.farmName,
            registryNumber: dto.registryNumber,
            region: dto.region,
            motivation: dto.motivation,
          },
          select: APPLICATION_SELECT,
        });
        await this.events.record(
          { type: 'BREEDER_APPLICATION_SUBMITTED', severity: 'INFO', userId: user.id, context, details: { applicationId: application.id } },
          tx,
        );
        return application;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiError('APPLICATION_OPEN');
      }
      throw error;
    }
  }

  latest(user: AuthUser): Promise<ApplicationView | null> {
    return this.prisma.breederApplication.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: APPLICATION_SELECT,
    });
  }

  async list(query: ApplicationsQueryDto): Promise<Page<AdminApplicationView>> {
    const where = query.status === undefined ? {} : { status: query.status };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.breederApplication.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: ADMIN_APPLICATION_SELECT,
        ...pageWindow(query.page),
      }),
      this.prisma.breederApplication.count({ where }),
    ]);
    return toPage(rows.map(toAdminView), query.page, total);
  }

  async decide(admin: AuthUser, id: string, decision: Decision, context: RequestContext): Promise<AdminApplicationView> {
    const decided = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.breederApplication.updateMany({
        where: { id, status: 'PENDING' },
        data: decision.approve
          ? { status: 'APPROVED', decidedById: admin.id }
          : { status: 'REJECTED', decidedById: admin.id, decisionReason: decision.reason },
      });
      if (moved.count === 0) {
        return null;
      }
      const application = await tx.breederApplication.findUniqueOrThrow({ where: { id }, select: ADMIN_APPLICATION_SELECT });
      if (decision.approve) {
        await tx.user.updateMany({ where: { id: application.user.id, role: 'BUYER' }, data: { role: 'BREEDER' } });
      }
      await this.events.record(
        {
          type: 'ADMIN_ACTION',
          severity: 'INFO',
          userId: admin.id,
          context,
          details: {
            action: decision.approve ? 'approve_application' : 'reject_application',
            applicationId: id,
            targetUserId: application.user.id,
            ...(decision.approve ? {} : { reason: decision.reason }),
          },
        },
        tx,
      );
      return application;
    });
    if (decided === null) {
      const exists = await this.prisma.breederApplication.findUnique({ where: { id }, select: { id: true } });
      throw new ApiError(exists === null ? 'NOT_FOUND' : 'APPLICATION_NOT_PENDING');
    }
    this.afterCommit.run('breeder-application-decided-email', () =>
      this.mail.send({
        to: decided.user.email,
        template: 'breeder-application-decided',
        data: decision.approve ? { approved: true } : { approved: false, reason: decision.reason },
      }),
    );
    return toAdminView(decided);
  }
}

function toAdminView(row: Prisma.BreederApplicationGetPayload<{ select: typeof ADMIN_APPLICATION_SELECT }>): AdminApplicationView {
  const { user, ...application } = row;
  return { ...application, applicant: user };
}
