import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiError } from '../common/errors/api-error.js';
import type { RequestContext } from '../common/http/request-context.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { MFA_CHALLENGE_AUDIENCE, MFA_CHALLENGE_TTL_SECONDS, SESSION_TTL_MS } from './auth.constants.js';
import { generateToken, hashToken } from './tokens.js';

export type IssuedSession = { accessToken: string; refreshToken: string; expiresAt: Date };

export type AccessClaims = { sub: string; sid: string };

type RefreshRecord = { id: string; createdAt: Date; session: { id: string; userId: string } };

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly events: SecurityEventsService,
  ) {}

  async create(userId: string, context: RequestContext, tx: Prisma.TransactionClient, mfa = false): Promise<IssuedSession> {
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const session = await tx.session.create({
      data: { userId, mfa, ip: context.ip, userAgent: context.userAgent, expiresAt },
      select: { id: true },
    });
    const refreshToken = await this.issueRefreshToken(session.id, tx);
    await this.events.record({ type: 'LOGIN_SUCCESS', severity: 'INFO', userId, context }, tx);
    return { accessToken: await this.signAccess({ sub: userId, sid: session.id }), refreshToken, expiresAt };
  }

  async refresh(token: string, context: RequestContext): Promise<IssuedSession> {
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        createdAt: true,
        session: {
          select: {
            id: true,
            userId: true,
            expiresAt: true,
            revokedAt: true,
            user: { select: { status: true } },
          },
        },
      },
    });
    if (record === null) {
      throw new ApiError('UNAUTHENTICATED');
    }
    const { session } = record;
    if (session.revokedAt !== null || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') {
      throw new ApiError('UNAUTHENTICATED');
    }
    const refreshToken = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.refreshToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      return consumed.count === 1 ? this.issueRefreshToken(session.id, tx) : null;
    });
    if (refreshToken === null) {
      await this.handleReuse(record, context);
      throw new ApiError('UNAUTHENTICATED');
    }
    const accessToken = await this.signAccess({ sub: session.userId, sid: session.id });
    return { accessToken, refreshToken, expiresAt: session.expiresAt };
  }

  issueMfaChallenge(userId: string): Promise<string> {
    return this.jwt.signAsync({ sub: userId }, { audience: MFA_CHALLENGE_AUDIENCE, expiresIn: MFA_CHALLENGE_TTL_SECONDS });
  }

  async verifyMfaChallenge(token: string): Promise<string> {
    const payload = await this.jwt
      .verifyAsync<{ sub?: unknown }>(token, { audience: MFA_CHALLENGE_AUDIENCE })
      .catch(() => null);
    if (typeof payload?.sub !== 'string') {
      throw new ApiError('UNAUTHENTICATED');
    }
    return payload.sub;
  }

  async revoke(sessionId: string, reason: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async revokeAll(userId: string, reason: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async revokeOthers(userId: string, keepSessionId: string, reason: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.session.updateMany({
      where: { userId, id: { not: keepSessionId }, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async setMfa(sessionId: string, mfa: boolean, tx: Prisma.TransactionClient): Promise<void> {
    await tx.session.update({ where: { id: sessionId }, data: { mfa } });
  }

  private async handleReuse(record: RefreshRecord, context: RequestContext): Promise<void> {
    await this.revoke(record.session.id, 'refresh_reuse');
    const usedSuccessors = await this.prisma.refreshToken.count({
      where: { sessionId: record.session.id, createdAt: { gt: record.createdAt }, usedAt: { not: null } },
    });
    const confirmed = usedSuccessors > 0;
    await this.events.record({
      type: confirmed ? 'REFRESH_TOKEN_REUSE' : 'REFRESH_TOKEN_REUSE_UNCONFIRMED',
      severity: confirmed ? 'HIGH' : 'WARN',
      userId: record.session.userId,
      context,
      details: { sessionId: record.session.id },
    });
  }

  private async issueRefreshToken(sessionId: string, tx: Prisma.TransactionClient): Promise<string> {
    const token = generateToken();
    await tx.refreshToken.create({ data: { sessionId, tokenHash: hashToken(token) } });
    return token;
  }

  private signAccess(claims: AccessClaims): Promise<string> {
    return this.jwt.signAsync(claims);
  }
}
