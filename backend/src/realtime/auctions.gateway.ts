import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { SkipThrottle } from '@nestjs/throttler';
import { isUUID } from 'class-validator';
import type { DefaultEventsMap, Namespace, Socket } from 'socket.io';
import { canViewAuction } from '../auctions/can-view-auction.js';
import { Public } from '../common/auth/public.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JOIN_THROTTLE, MAX_ROOMS_PER_CONNECTION, REALTIME_NAMESPACE } from './realtime.constants.js';

export type RoomAck = { ok: true } | { ok: false; code: 'INVALID_ROOM' | 'ROOM_LIMIT' | 'NOT_FOUND' };

type SocketData = { joins?: { startedAt: number; count: number } };

type AuctionSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

export function auctionRoom(auctionId: string): string {
  return `auction:${auctionId.toLowerCase()}`;
}

function auctionIdOf(body: unknown): string | null {
  const auctionId = (body as { auctionId?: unknown } | null | undefined)?.auctionId;
  return isUUID(auctionId) ? (auctionId as string) : null;
}

function countJoin(socket: AuctionSocket): number {
  const now = Date.now();
  const current = socket.data.joins;
  const joins = current === undefined || now - current.startedAt >= JOIN_THROTTLE.ttlMs ? { startedAt: now, count: 0 } : current;
  joins.count += 1;
  socket.data.joins = joins;
  return joins.count;
}

@Public()
@SkipThrottle()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class AuctionsGateway {
  @WebSocketServer()
  readonly namespace!: Namespace;

  constructor(private readonly prisma: PrismaService) {}

  @SubscribeMessage('join')
  async join(@ConnectedSocket() socket: AuctionSocket, @MessageBody() body: unknown): Promise<RoomAck> {
    if (countJoin(socket) > JOIN_THROTTLE.limit) {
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
  async leave(@ConnectedSocket() socket: AuctionSocket, @MessageBody() body: unknown): Promise<RoomAck> {
    const auctionId = auctionIdOf(body);
    if (auctionId === null) {
      return { ok: false, code: 'INVALID_ROOM' };
    }
    await socket.leave(auctionRoom(auctionId));
    return { ok: true };
  }
}
