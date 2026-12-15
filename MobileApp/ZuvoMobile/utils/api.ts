import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import { GATEWAY_URL } from './config';
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  clearSessionTokens,
  getAccessToken,
  getRefreshToken,
  setToken,
  storeSessionTokens,
} from './tokenStorage';

const NO_REFRESH_PATHS = ['/api/v1/auth/refresh-token', '/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/logout'];

const api = axios.create({
  baseURL: GATEWAY_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    // Tells the auth service to return the refresh token in the response body
    // (native apps cannot use the httpOnly cookie the web client relies on).
    'X-Client-Platform': 'mobile',
  },
});

type SessionListener = () => void;
const sessionListeners = new Set<SessionListener>();
type TokenRefreshListener = (token: string) => void;
const tokenRefreshListeners = new Set<TokenRefreshListener>();

/** Notified when the session could not be restored (user must sign in again). */
export const onSessionExpired = (listener: SessionListener) => {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
};

/** Notified whenever the access token is refreshed so realtime sockets can reconnect. */
export const onTokenRefreshed = (listener: TokenRefreshListener) => {
  tokenRefreshListeners.add(listener);
  return () => {
    tokenRefreshListeners.delete(listener);
  };
};

const emitSessionExpired = () => {
  sessionListeners.forEach((listener) => listener());
};

const emitTokenRefreshed = (token: string) => {
  tokenRefreshListeners.forEach((listener) => listener(token));
};

export interface ActiveOrgContextState {
  orgId: string | null;
  orgName: string | null;
  slug: string | null;
  role: string | null;
  logo: string | null;
}

let activeOrgState: ActiveOrgContextState = {
  orgId: null,
  orgName: null,
  slug: null,
  role: null,
  logo: null,
};
const orgListeners = new Set<() => void>();

export function setActiveOrgContext(
  orgId: string | null,
  orgName: string | null = null,
  meta?: { slug?: string | null; role?: string | null; logo?: string | null }
) {
  activeOrgState = orgId
    ? {
        orgId: String(orgId),
        orgName: orgName || 'Organization',
        slug: meta?.slug || null,
        role: meta?.role || null,
        logo: meta?.logo || null,
      }
    : { orgId: null, orgName: null, slug: null, role: null, logo: null };
  orgListeners.forEach((cb) => cb());
}

export function getActiveOrgContext(): ActiveOrgContextState {
  return activeOrgState;
}

export function subscribeOrgContext(cb: () => void) {
  orgListeners.add(cb);
  return () => {
    orgListeners.delete(cb);
  };
}

api.interceptors.request.use(
  async (config) => {
    const token = await getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (activeOrgState.orgId) {
      config.headers['X-Act-As-Org'] = activeOrgState.orgId;
    } else if (config.headers && 'X-Act-As-Org' in config.headers) {
      delete config.headers['X-Act-As-Org'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let refreshPromise: Promise<string | null> | null = null;

/** Single-flight token refresh: concurrent 401s share one refresh request. */
export const refreshAccessToken = async (): Promise<string | null> => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const refreshToken = await getRefreshToken();
        if (!refreshToken) return null;

        const { data } = await axios.post(
          `${GATEWAY_URL}/api/v1/auth/refresh-token`,
          { refreshToken },
          { headers: { 'Content-Type': 'application/json', 'X-Client-Platform': 'mobile' }, timeout: 15000 }
        );

        if (data?.success && data.accessToken) {
          await setToken(ACCESS_TOKEN_KEY, data.accessToken);
          if (data.refreshToken) {
            await setToken(REFRESH_TOKEN_KEY, data.refreshToken);
          }
          emitTokenRefreshed(data.accessToken);
          return data.accessToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;

    const status = error.response?.status;
    const url = original?.url || '';

    if (status === 401 && original && !original._retry && !NO_REFRESH_PATHS.some((p) => url.includes(p))) {
      original._retry = true;
      const accessToken = await refreshAccessToken();

      if (accessToken) {
        // Drop the stale header; the request interceptor re-attaches the new token.
        const headers = original.headers as { delete?: (name: string) => void } & Record<string, unknown>;
        if (headers && typeof headers.delete === 'function') {
          headers.delete('Authorization');
          headers.delete('authorization');
        } else if (headers) {
          delete headers.Authorization;
          delete headers.authorization;
        }
        return api(original);
      }

      // Refresh failed: drop stale credentials and force a new sign-in.
      await clearSessionTokens();
      emitSessionExpired();
    }

    return Promise.reject(error);
  }
);

export const storeTokens = storeSessionTokens;
export const clearTokens = clearSessionTokens;

export default api;
