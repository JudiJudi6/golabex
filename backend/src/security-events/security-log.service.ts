import { Injectable } from '@nestjs/common';
import { type Page, pageWindow, toPage } from '../common/http/pagination.js';
import type { Prisma, Severity } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SecurityEventsQueryDto } from './security-log.dto.js';

export type SecurityEventView = {
  id: string;
  createdAt: Date;
  type: string;
  severity: Severity;
  user: { id: string; displayName: string } | null;
  ip: string | null;
  requestId: string | null;
  details: Prisma.JsonValue;
};

const SECURITY_EVENT_SELECT = {
  id: true,
  createdAt: true,
  type: true,
  severity: true,
  user: { select: { id: true, displayName: true } },
  ip: true,
  requestId: true,
  details: true,
} as const satisfies Prisma.SecurityEventSelect;

@Injectable()
export class SecurityLogService {
  constructor(private readonly prisma: PrismaService) {}

  async list({ type, severity, userId, from, to, page }: SecurityEventsQueryDto): Promise<Page<SecurityEventView>> {
    const createdAt = { gte: from === undefined ? undefined : new Date(from), lt: to === undefined ? undefined : new Date(to) };
    const where = { type, severity, userId, createdAt };
    const [total, events] = await this.prisma.$transaction([
      this.prisma.securityEvent.count({ where }),
      this.prisma.securityEvent.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: SECURITY_EVENT_SELECT,
        ...pageWindow(page),
      }),
    ]);
    return toPage(events, page, total);
  }
}
