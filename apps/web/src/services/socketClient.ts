import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL } from './apiClient';

function getSocketBaseUrl(): string {
  if (API_BASE_URL) {
    return API_BASE_URL;
  }
  return window.location.origin;
}

export function createCustomerOrderSocket(params: {
  qrToken: string;
  orderId: string;
  orderToken: string;
}): Socket {
  return io(getSocketBaseUrl(), {
    auth: {
      qrToken: params.qrToken,
      orderId: params.orderId,
      orderToken: params.orderToken,
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}

export function createCustomerTableSocket(qrToken: string): Socket {
  return io(getSocketBaseUrl(), {
    auth: {
      qrToken,
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}

export function createStaffSocket(token: string): Socket {
  return io(getSocketBaseUrl(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
