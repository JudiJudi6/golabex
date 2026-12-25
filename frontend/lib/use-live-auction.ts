'use client';

import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { BidPlacedEvent } from './bidding';

export type Connection = 'connecting' | 'live' | 'lost' | 'off';

type RoomAck = { ok: true } | { ok: false; code: string };
type LiveHandlers = { onJoined: () => void; onBid: (event: BidPlacedEvent) => void; onChanged: () => void };

const QUIET_CONNECT_MS = 5000;
const JOIN_TIMEOUT_MS = 5000;
const MAX_RECONNECT_DELAY_MS = 10_000;

export function useLiveAuction(auctionId: string, enabled: boolean, handlers: LiveHandlers): Connection {
  const [connection, setConnection] = useState<Connection>('connecting');
  const latest = useRef(handlers);

  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    setConnection('connecting');
    const socket = io('/auctions', { transports: ['websocket'], forceNew: true, reconnectionDelayMax: MAX_RECONNECT_DELAY_MS });
    const quiet = setTimeout(() => setConnection((now) => (now === 'connecting' ? 'lost' : now)), QUIET_CONNECT_MS);

    socket.on('connect', () => {
      socket
        .timeout(JOIN_TIMEOUT_MS)
        .emitWithAck('join', { auctionId })
        .then((ack: RoomAck) => {
          setConnection(ack.ok ? 'live' : 'off');
          if (ack.ok || ack.code === 'NOT_FOUND') {
            latest.current.onJoined();
          }
        })
        .catch(() => {
          if (socket.connected) {
            setConnection('off');
          }
        });
    });
    socket.on('disconnect', () => setConnection('lost'));
    socket.on('bid.placed', (event: BidPlacedEvent) => latest.current.onBid(event));
    socket.on('auction.ended', () => latest.current.onChanged());
    socket.on('auction.blocked', () => latest.current.onChanged());

    return () => {
      clearTimeout(quiet);
      socket.off();
      socket.disconnect();
    };
  }, [auctionId, enabled]);

  return connection;
}
