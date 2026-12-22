import type { ApiErrorResponse, ApiSuccessResponse } from '@restaurant-saas/shared';
import { getStaffAccessToken } from '../utils/storage';

const rawBaseUrl = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
export const API_BASE_URL = rawBaseUrl.trim().replace(/\/$/, '');

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type UnauthorizedListener = () => void;
let unauthorizedListener: UnauthorizedListener | null = null;

export function registerUnauthorizedHandler(listener: UnauthorizedListener | null): void {
  unauthorizedListener = listener;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
  useStaffToken?: boolean;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  skipUnauthorizedHandler?: boolean;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    token,
    useStaffToken = false,
    headers = {},
    signal,
    skipUnauthorizedHandler = false,
  } = options;

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...headers,
  };

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  const resolvedToken = token ?? (useStaffToken ? getStaffAccessToken() : null);
  if (resolvedToken) {
    requestHeaders.Authorization = `Bearer ${resolvedToken}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(
      'Unable to connect right now. Please check your internet connection and try again.',
      0,
      'NETWORK_ERROR',
    );
  }

  let parsedBody: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    parsedBody = await response.json();
  }

  if (!response.ok) {
    const errorPayload = parsedBody as ApiErrorResponse | null;
    const code = errorPayload?.error?.code ?? 'HTTP_ERROR';
    const message = errorPayload?.error?.message ?? 'Something went wrong. Please try again.';
    const details = errorPayload?.error?.details;

    if (response.status === 401 && !skipUnauthorizedHandler && unauthorizedListener) {
      unauthorizedListener();
    }

    throw new ApiClientError(message, response.status, code, details);
  }

  const successPayload = parsedBody as ApiSuccessResponse<T> | null;
  if (successPayload && typeof successPayload === 'object' && 'data' in successPayload) {
    return successPayload.data;
  }

  return parsedBody as T;
}
