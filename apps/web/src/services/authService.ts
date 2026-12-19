import {
  API_ROUTES,
  type AuthLoginResponseDto,
  type AuthMeResponseDto,
  type LoginRequestDto,
} from '@restaurant-saas/shared';
import { apiRequest } from './apiClient';

export async function loginStaffApi(payload: LoginRequestDto): Promise<AuthLoginResponseDto> {
  return apiRequest<AuthLoginResponseDto>(`${API_ROUTES.AUTH}/login`, {
    method: 'POST',
    body: payload,
    skipUnauthorizedHandler: true,
  });
}

export async function fetchAuthenticatedStaffApi(
  token?: string,
  signal?: AbortSignal,
): Promise<AuthMeResponseDto> {
  return apiRequest<AuthMeResponseDto>(`${API_ROUTES.AUTH}/me`, {
    method: 'GET',
    token: token ?? null,
    useStaffToken: !token,
    signal,
  });
}
