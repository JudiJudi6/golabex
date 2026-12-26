import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { InjectThrottlerStorage, SkipThrottle, type ThrottlerStorage } from '@nestjs/throttler';
import { isUUID } from 'class-validator';
import type { Namespace, Socket } from 'socket.io';
import { canViewAuction } from '../auctions/can-view-auction.js';
import { Public } from '../common/auth/public.decorator.js';
import { GLOBAL_THROTTLE } from '../common/security.constants.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { clientKey } from '../common/http/client-key.js';
import { clientIpOf } from './client-ip.js';
import { JOIN_THROTTLER, MAX_ROOMS_PER_CONNECTION, REALTIME_NAMESPACE } from './realtime.constants.js';

export type RoomAck = { ok: true } | { ok: false; code: 'INVALID_ROOM' | 'ROOM_LIMIT' | 'NOT_FOUND' };

export function auctionRoom(auctionId: string): string {
  return `auction:${auctionId.toLowerCase()}`;
}

function auctionIdOf(body: unknown): string | null {
  const auctionId = (body as { auctionId?: unknown } | null | undefined)?.auctionId;
  return isUUID(auctionId) ? (auctionId as string) : null;
}

@Public()
@SkipThrottle()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class AuctionsGateway {
  @WebSocketServer()
  readonly namespace!: Namespace;

  constructor(
    private readonly prisma: PrismaService,
    @InjectThrottlerStorage() private readonly throttler: ThrottlerStorage,
  ) {}

  @SubscribeMessage('join')
  async join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<RoomAck> {
    if (await this.exceedsJoinLimit(socket)) {
      return { ok: false, code: 'ROOM_LIMIT' };
    }
    const auctionId = auctionIdOf(body);
    if (auctionId === null) {
      return { ok: false, code: 'INVALID_ROOM' };
    }
    const auction = await this.prisma.auction.findUnique({ where: { id: auctionId }, select: { status: true, sellerId: true } });
    if (auction === null || !canViewAuction(auction, undefined)) {
      return { ok: false, code: 'NOT_FOUND' };
    }
    const room = auctionRoom(auctionId);
    const joinedRooms = [...socket.rooms].filter((name) => name !== socket.id && name !== room).length;
    if (joinedRooms >= MAX_ROOMS_PER_CONNECTION) {
      return { ok: false, code: 'ROOM_LIMIT' };
    }
    await socket.join(room);
    return { ok: true };
  }

  @SubscribeMessage('leave')
  async leave(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<RoomAck> {
    const auctionId = auctionIdOf(body);
    if (auctionId === null) {
      return { ok: false, code: 'INVALID_ROOM' };
    }
    await socket.leave(auctionRoom(auctionId));
    return { ok: true };
  }

  private async exceedsJoinLimit(socket: Socket): Promise<boolean> {
    const { ttlMs, limit } = GLOBAL_THROTTLE;
    const key = `${JOIN_THROTTLER}:${clientKey(clientIpOf(socket.request))}`;
    const { isBlocked } = await this.throttler.increment(key, ttlMs, limit, ttlMs, JOIN_THROTTLER);
    return isBlocked;
  }
}
