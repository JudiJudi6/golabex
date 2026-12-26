import type { IncomingMessage } from 'node:http';
import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';
import { USER_AGENT_MAX_LENGTH } from '../common/security.constants.js';
import type { SecurityEventsService } from '../security-events/security-events.service.js';
import { clientKey } from '../common/http/client-key.js';
import { clientIpOf } from './client-ip.js';
import { MAX_CONNECTIONS_PER_IP, MAX_MESSAGE_BYTES } from './realtime.constants.js';

type RawConnection = { request: IncomingMessage; once(event: 'close', listener: () => void): void };

export class RealtimeAdapter extends IoAdapter {
  private readonly connections = new Map<string, number>();

  constructor(
    app: INestApplicationContext,
    private readonly appOrigin: string,
    private readonly events: SecurityEventsService,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: Partial<ServerOptions>): Server {
    const server = super.createIOServer(port, {
      ...options,
      transports: ['websocket'],
      serveClient: false,
      maxHttpBufferSize: MAX_MESSAGE_BYTES,
      allowRequest: (request: IncomingMessage, decide: (reason: string | null, allowed: boolean) => void) => {
        const reason = this.rejectionOf(request);
        decide(reason, reason === null);
      },
    } as ServerOptions);
    server.engine.on('connection', (connection: RawConnection) => this.track(connection));
    return server;
  }

  private rejectionOf(request: IncomingMessage): string | null {
    const ip = clientIpOf(request);
    if (request.headers.origin !== this.appOrigin) {
      const userAgent = request.headers['user-agent']?.slice(0, USER_AGENT_MAX_LENGTH) ?? null;
      void this.events.recordAggregated('ORIGIN_REJECTED', 'WARN', { ip, userAgent, requestId: null });
      return 'ORIGIN_REJECTED';
    }
    return (this.connections.get(clientKey(ip)) ?? 0) >= MAX_CONNECTIONS_PER_IP ? 'TOO_MANY_CONNECTIONS' : null;
  }

  private track(connection: RawConnection): void {
    const key = clientKey(clientIpOf(connection.request));
    this.connections.set(key, (this.connections.get(key) ?? 0) + 1);
    connection.once('close', () => {
      const remaining = (this.connections.get(key) ?? 1) - 1;
      if (remaining > 0) {
        this.connections.set(key, remaining);
      } else {
        this.connections.delete(key);
      }
    });
  }
}
