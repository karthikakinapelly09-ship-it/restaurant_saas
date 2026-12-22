import {
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  SOCKET_EVENTS,
  type SocketAckResponse,
  type WaiterRequestDto,
  type WaiterRequestRealtimeEventPayload,
  WaiterRequestStatus,
} from '@restaurant-saas/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';
import { ApiClientError } from '../services/apiClient';
import { createStaffSocket } from '../services/socketClient';
import {
  acknowledgeWaiterRequestApi,
  listWaiterRequestsApi,
  resolveWaiterRequestApi,
} from '../services/waiterRequestsService';
import {
  StaffRealtimeContext,
  type StaffRealtimeContextValue,
  useAuth,
  useNotificationSound,
  useToast,
} from './contextStore';

function upsertWaiterRequests(
  existing: WaiterRequestDto[],
  incoming: WaiterRequestDto[],
): WaiterRequestDto[] {
  const byId = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return [...byId.values()].sort(
    (a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime(),
  );
}

export function StaffRealtimeProvider({ children }: { children: ReactNode }) {
  const { accessToken } = useAuth();
  const { notify } = useToast();
  const { playNewOrderCue, playWaiterRequestCue } = useNotificationSound();

  const [connected, setConnected] = useState(false);
  const [waiterRequests, setWaiterRequests] = useState<WaiterRequestDto[]>([]);
  const [waiterLoading, setWaiterLoading] = useState(true);
  const [waiterError, setWaiterError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const hasConnectedOnceRef = useRef(false);
  const lastOrderSyncedAtRef = useRef<string | undefined>(undefined);
  const lastWaiterSyncedAtRef = useRef<string | undefined>(undefined);

  // Deduplication sets so historical loads, reconnect syncs, and duplicate events never replay sounds
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const knownWaiterRequestIdsRef = useRef<Set<string>>(new Set());

  const orderEventListenersRef = useRef<Set<(payload: OrderRealtimeEventPayload) => void>>(
    new Set(),
  );
  const orderSyncListenersRef = useRef<Set<(orders: OrderDetailDto[]) => void>>(new Set());

  const playNewOrderCueRef = useRef(playNewOrderCue);
  const playWaiterRequestCueRef = useRef(playWaiterRequestCue);
  const notifyRef = useRef(notify);

  playNewOrderCueRef.current = playNewOrderCue;
  playWaiterRequestCueRef.current = playWaiterRequestCue;
  notifyRef.current = notify;

  const registerOrderIds = useCallback((orderIds: string[]) => {
    for (const id of orderIds) {
      knownOrderIdsRef.current.add(id);
    }
  }, []);

  const refreshWaiterRequests = useCallback(async () => {
    if (!accessToken) {
      setWaiterRequests([]);
      setWaiterLoading(false);
      return;
    }

    setWaiterLoading(true);
    setWaiterError(null);
    try {
      const data = await listWaiterRequestsApi({ limit: 100 });
      for (const req of data) {
        knownWaiterRequestIdsRef.current.add(req.id);
      }
      setWaiterRequests(data);
    } catch (err) {
      setWaiterError(
        err instanceof ApiClientError ? err.message : 'Unable to load waiter requests.',
      );
    } finally {
      setWaiterLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    knownOrderIdsRef.current = new Set();
    knownWaiterRequestIdsRef.current = new Set();
    void refreshWaiterRequests();
  }, [refreshWaiterRequests]);

  const syncOrdersNow = useCallback((activeOnly = false) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      return;
    }

    socket.emit(
      SOCKET_EVENTS.SYNC_ORDERS,
      {
        ...(lastOrderSyncedAtRef.current ? { since: lastOrderSyncedAtRef.current } : {}),
        activeOnly,
      },
      (ack: SocketAckResponse<{ orders: OrderDetailDto[]; syncedAt: string }>) => {
        if (ack?.ok) {
          lastOrderSyncedAtRef.current = ack.data.syncedAt;
          for (const order of ack.data.orders) {
            knownOrderIdsRef.current.add(order.id);
          }
          for (const listener of orderSyncListenersRef.current) {
            listener(ack.data.orders);
          }
        }
      },
    );
  }, []);

  useEffect(() => {
    if (!accessToken) {
      setConnected(false);
      return;
    }

    hasConnectedOnceRef.current = false;
    const initialNow = new Date().toISOString();
    lastOrderSyncedAtRef.current = initialNow;
    lastWaiterSyncedAtRef.current = initialNow;

    const socket = createStaffSocket(accessToken);
    socketRef.current = socket;

    const handleOrderEvent = (payload: OrderRealtimeEventPayload) => {
      lastOrderSyncedAtRef.current = payload.emittedAt;

      const isAlreadyKnown = knownOrderIdsRef.current.has(payload.order.id);
      knownOrderIdsRef.current.add(payload.order.id);

      if (payload.event === SOCKET_EVENTS.NEW_ORDER && !isAlreadyKnown) {
        notifyRef.current({
          tone: 'info',
          title: `New Order #${payload.order.orderNumber}`,
          message: `Table ${payload.order.table.tableNumber} • ${payload.order.items.length} items`,
        });
        playNewOrderCueRef.current();
      } else if (payload.event === SOCKET_EVENTS.ORDER_CANCELLED) {
        notifyRef.current({
          tone: 'warning',
          title: `Order #${payload.order.orderNumber} Cancelled`,
          message: `Table ${payload.order.table.tableNumber}`,
        });
      }

      for (const listener of orderEventListenersRef.current) {
        listener(payload);
      }
    };

    const handleWaiterEvent = (payload: WaiterRequestRealtimeEventPayload) => {
      lastWaiterSyncedAtRef.current = payload.emittedAt;
      const req = payload.waiterRequest;
      const isAlreadyKnown = knownWaiterRequestIdsRef.current.has(req.id);
      knownWaiterRequestIdsRef.current.add(req.id);

      setWaiterRequests((prev) => upsertWaiterRequests(prev, [req]));

      if (payload.event === SOCKET_EVENTS.WAITER_REQUESTED && !isAlreadyKnown) {
        notifyRef.current({
          tone: 'warning',
          title: `Waiter Requested — Table ${req.table.tableNumber}`,
          message: `${req.restaurant.name} requires table assistance`,
        });
        playWaiterRequestCueRef.current();
      }
    };

    socket.on('connect', () => {
      setConnected(true);
      if (hasConnectedOnceRef.current) {
        socket.emit(
          SOCKET_EVENTS.SYNC_ORDERS,
          {
            ...(lastOrderSyncedAtRef.current ? { since: lastOrderSyncedAtRef.current } : {}),
            activeOnly: false,
          },
          (ack: SocketAckResponse<{ orders: OrderDetailDto[]; syncedAt: string }>) => {
            if (ack?.ok) {
              lastOrderSyncedAtRef.current = ack.data.syncedAt;
              for (const order of ack.data.orders) {
                knownOrderIdsRef.current.add(order.id);
              }
              for (const listener of orderSyncListenersRef.current) {
                listener(ack.data.orders);
              }
            }
          },
        );

        socket.emit(
          SOCKET_EVENTS.SYNC_WAITER_REQUESTS,
          {
            ...(lastWaiterSyncedAtRef.current ? { since: lastWaiterSyncedAtRef.current } : {}),
            activeOnly: false,
          },
          (ack: SocketAckResponse<{ waiterRequests: WaiterRequestDto[]; syncedAt: string }>) => {
            if (ack?.ok) {
              lastWaiterSyncedAtRef.current = ack.data.syncedAt;
              for (const req of ack.data.waiterRequests) {
                knownWaiterRequestIdsRef.current.add(req.id);
              }
              if (ack.data.waiterRequests.length > 0) {
                setWaiterRequests((prev) => upsertWaiterRequests(prev, ack.data.waiterRequests));
              }
            }
          },
        );
      }
      hasConnectedOnceRef.current = true;
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    const orderEvents = [
      SOCKET_EVENTS.NEW_ORDER,
      SOCKET_EVENTS.ORDER_ACCEPTED,
      SOCKET_EVENTS.ORDER_PREPARING,
      SOCKET_EVENTS.ORDER_READY,
      SOCKET_EVENTS.ORDER_SERVED,
      SOCKET_EVENTS.ORDER_CANCELLED,
      SOCKET_EVENTS.PAYMENT_UPDATED,
    ] as const;

    for (const eventName of orderEvents) {
      socket.on(eventName, handleOrderEvent);
    }

    const waiterEvents = [
      SOCKET_EVENTS.WAITER_REQUESTED,
      SOCKET_EVENTS.WAITER_ACKNOWLEDGED,
      SOCKET_EVENTS.WAITER_RESOLVED,
    ] as const;

    for (const eventName of waiterEvents) {
      socket.on(eventName, handleWaiterEvent);
    }

    return () => {
      for (const eventName of orderEvents) {
        socket.off(eventName, handleOrderEvent);
      }
      for (const eventName of waiterEvents) {
        socket.off(eventName, handleWaiterEvent);
      }
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [accessToken]);

  const acknowledgeWaiterRequest = useCallback(async (requestId: string) => {
    const updated = await acknowledgeWaiterRequestApi(requestId);
    knownWaiterRequestIdsRef.current.add(updated.id);
    setWaiterRequests((prev) => upsertWaiterRequests(prev, [updated]));
    return updated;
  }, []);

  const resolveWaiterRequest = useCallback(async (requestId: string) => {
    const updated = await resolveWaiterRequestApi(requestId);
    knownWaiterRequestIdsRef.current.add(updated.id);
    setWaiterRequests((prev) => upsertWaiterRequests(prev, [updated]));
    return updated;
  }, []);

  const subscribeOrderEvents = useCallback(
    (listener: (payload: OrderRealtimeEventPayload) => void) => {
      orderEventListenersRef.current.add(listener);
      return () => {
        orderEventListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const subscribeSyncOrders = useCallback((listener: (orders: OrderDetailDto[]) => void) => {
    orderSyncListenersRef.current.add(listener);
    return () => {
      orderSyncListenersRef.current.delete(listener);
    };
  }, []);

  const counts = useMemo(() => {
    let pending = 0;
    let active = 0;
    for (const req of waiterRequests) {
      if (req.status === WaiterRequestStatus.PENDING) {
        pending += 1;
        active += 1;
      } else if (req.status === WaiterRequestStatus.ACKNOWLEDGED) {
        active += 1;
      }
    }
    return { pending, active };
  }, [waiterRequests]);

  const value = useMemo<StaffRealtimeContextValue>(
    () => ({
      connected,
      waiterRequests,
      pendingWaiterCount: counts.pending,
      activeWaiterCount: counts.active,
      waiterLoading,
      waiterError,
      refreshWaiterRequests,
      acknowledgeWaiterRequest,
      resolveWaiterRequest,
      registerOrderIds,
      syncOrdersNow,
      subscribeOrderEvents,
      subscribeSyncOrders,
    }),
    [
      connected,
      waiterRequests,
      counts.pending,
      counts.active,
      waiterLoading,
      waiterError,
      refreshWaiterRequests,
      acknowledgeWaiterRequest,
      resolveWaiterRequest,
      registerOrderIds,
      syncOrdersNow,
      subscribeOrderEvents,
      subscribeSyncOrders,
    ],
  );

  return <StaffRealtimeContext.Provider value={value}>{children}</StaffRealtimeContext.Provider>;
}
