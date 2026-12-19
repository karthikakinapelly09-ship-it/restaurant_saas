import {
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  SOCKET_EVENTS,
  type SocketAckResponse,
} from '@restaurant-saas/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { createStaffSocket } from '../services/socketClient';

interface UseStaffOrderSocketOptions {
  accessToken: string | null;
  activeOnly?: boolean;
  onOrderEvent: (payload: OrderRealtimeEventPayload) => void;
  onSyncOrders: (orders: OrderDetailDto[]) => void;
}

interface UseStaffOrderSocketResult {
  connected: boolean;
  syncNow: () => void;
}

export function useStaffOrderSocket({
  accessToken,
  activeOnly = false,
  onOrderEvent,
  onSyncOrders,
}: UseStaffOrderSocketOptions): UseStaffOrderSocketResult {
  const [connected, setConnected] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const hasConnectedOnceRef = useRef(false);
  const lastSyncedAtRef = useRef<string | undefined>(undefined);
  const onOrderEventRef = useRef(onOrderEvent);
  const onSyncOrdersRef = useRef(onSyncOrders);

  onOrderEventRef.current = onOrderEvent;
  onSyncOrdersRef.current = onSyncOrders;

  const syncNow = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      return;
    }

    socket.emit(
      SOCKET_EVENTS.SYNC_ORDERS,
      {
        ...(lastSyncedAtRef.current ? { since: lastSyncedAtRef.current } : {}),
        activeOnly,
      },
      (ack: SocketAckResponse<{ orders: OrderDetailDto[]; syncedAt: string }>) => {
        if (ack?.ok) {
          lastSyncedAtRef.current = ack.data.syncedAt;
          onSyncOrdersRef.current(ack.data.orders);
        }
      },
    );
  }, [activeOnly]);

  useEffect(() => {
    if (!accessToken) {
      setConnected(false);
      return;
    }

    hasConnectedOnceRef.current = false;
    lastSyncedAtRef.current = new Date().toISOString();

    const socket = createStaffSocket(accessToken);
    socketRef.current = socket;

    const handleEvent = (payload: OrderRealtimeEventPayload) => {
      lastSyncedAtRef.current = payload.emittedAt;
      onOrderEventRef.current(payload);
    };

    socket.on('connect', () => {
      setConnected(true);
      if (hasConnectedOnceRef.current) {
        socket.emit(
          SOCKET_EVENTS.SYNC_ORDERS,
          {
            ...(lastSyncedAtRef.current ? { since: lastSyncedAtRef.current } : {}),
            activeOnly,
          },
          (ack: SocketAckResponse<{ orders: OrderDetailDto[]; syncedAt: string }>) => {
            if (ack?.ok) {
              lastSyncedAtRef.current = ack.data.syncedAt;
              onSyncOrdersRef.current(ack.data.orders);
            }
          },
        );
      }
      hasConnectedOnceRef.current = true;
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    const events = [
      SOCKET_EVENTS.NEW_ORDER,
      SOCKET_EVENTS.ORDER_ACCEPTED,
      SOCKET_EVENTS.ORDER_PREPARING,
      SOCKET_EVENTS.ORDER_READY,
      SOCKET_EVENTS.ORDER_SERVED,
      SOCKET_EVENTS.ORDER_CANCELLED,
      SOCKET_EVENTS.PAYMENT_UPDATED,
    ] as const;

    for (const eventName of events) {
      socket.on(eventName, handleEvent);
    }

    return () => {
      for (const eventName of events) {
        socket.off(eventName, handleEvent);
      }
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [accessToken, activeOnly]);

  return { connected, syncNow };
}
