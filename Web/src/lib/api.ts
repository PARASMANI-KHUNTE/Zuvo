import axios, { InternalAxiosRequestConfig, AxiosResponse } from "axios";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:5000/api/v1";

const apiClient = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    headers: {
        "Content-Type": "application/json",
    },
});

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

// Endpoints that must never trigger the silent-refresh flow (refresh itself,
// and the flows that already handle their own auth errors).
const NO_REFRESH_PATHS = [
    "/auth/refresh-token",
    "/auth/login",
    "/auth/register",
    "/auth/logout",
    "/auth/change-password",
];

let refreshPromise: Promise<string | null> | null = null;
let lastRefreshedUser: unknown = null;

export const consumeLastRefreshedUser = (): unknown => {
    const user = lastRefreshedUser;
    lastRefreshedUser = null;
    return user;
};

const makeRequestId = (): string => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

/**
 * Exchange the httpOnly refresh cookie for a fresh access token.
 * Single-flight: concurrent 401s share one refresh request.
 */
export const refreshAccessToken = (): Promise<string | null> => {
    if (!refreshPromise) {
        refreshPromise = axios
            .post(
                `${API_BASE_URL}/auth/refresh-token`,
                {},
                { withCredentials: true, headers: { "X-Request-ID": makeRequestId() } }
            )
            .then((res) => {
                const token: string | null = res.data?.accessToken || null;
                lastRefreshedUser = res.data?.user || null;
                if (token) {
                    // AuthContext listens for this and updates its tokenRef/state,
                    // which also refreshes the socket connection.
                    window.dispatchEvent(
                        new CustomEvent("zuvo:token-refreshed", {
                            detail: { accessToken: token, user: res.data?.user || null },
                        })
                    );
                }
                return token;
            })
            .catch((err) => {
                const status = err?.response?.status;
                if (status === 401 || status === 403) {
                    window.dispatchEvent(new CustomEvent("zuvo:session-expired"));
                }
                return null;
            })
            .finally(() => {
                refreshPromise = null;
            });
    }
    return refreshPromise;
};

// Active Organization "Act As" context header helper
export interface ActiveOrgContextState {
    orgId: string | null;
    orgName: string | null;
    slug: string | null;
    role: string | null;
    logo: string | null;
}

const ORG_STORAGE_KEY = "zuvo_active_org_v1";
let activeOrgState: ActiveOrgContextState = {
    orgId: null,
    orgName: null,
    slug: null,
    role: null,
    logo: null,
};
let orgHydrated = false;
const orgListeners = new Set<() => void>();

export function hydrateActiveOrgContext(notify = true): ActiveOrgContextState {
    if (!orgHydrated && typeof window !== "undefined") {
        orgHydrated = true;
        try {
            const raw = window.localStorage.getItem(ORG_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.orgId) {
                    activeOrgState = {
                        orgId: String(parsed.orgId),
                        orgName: parsed.orgName ? String(parsed.orgName) : "Organization",
                        slug: parsed.slug ? String(parsed.slug) : null,
                        role: parsed.role ? String(parsed.role) : null,
                        logo: parsed.logo ? String(parsed.logo) : null,
                    };
                    if (notify) {
                        orgListeners.forEach((cb) => cb());
                    }
                }
            }
        } catch {
            // ignore malformed storage
        }
    }
    return activeOrgState;
}

export function setActiveOrgContext(
    orgId: string | null,
    orgName: string | null = null,
    meta?: { slug?: string | null; role?: string | null; logo?: string | null }
) {
    orgHydrated = true;
    activeOrgState = orgId
        ? {
              orgId: String(orgId),
              orgName: orgName || "Organization",
              slug: meta?.slug || null,
              role: meta?.role || null,
              logo: meta?.logo || null,
          }
        : { orgId: null, orgName: null, slug: null, role: null, logo: null };

    if (typeof window !== "undefined") {
        try {
            if (activeOrgState.orgId) {
                window.localStorage.setItem(ORG_STORAGE_KEY, JSON.stringify(activeOrgState));
            } else {
                window.localStorage.removeItem(ORG_STORAGE_KEY);
            }
        } catch {
            // ignore storage errors
        }
    }
    orgListeners.forEach((cb) => cb());
}

export function getActiveOrgContext(): ActiveOrgContextState {
    return activeOrgState;
}

export function subscribeOrgContext(cb: () => void) {
    orgListeners.add(cb);
    return () => { orgListeners.delete(cb); };
}

// Request Interceptor for Correlation ID + X-Act-As-Org
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    hydrateActiveOrgContext(false);
    const requestId = makeRequestId();
    if (config.headers) {
        config.headers["X-Request-ID"] = requestId;
        const hasExplicitOrgHeader =
            typeof config.headers.has === "function"
                ? config.headers.has("X-Act-As-Org")
                : Object.prototype.hasOwnProperty.call(config.headers, "X-Act-As-Org");
        if (!hasExplicitOrgHeader) {
            if (activeOrgState.orgId) {
                config.headers["X-Act-As-Org"] = activeOrgState.orgId;
            } else {
                delete config.headers["X-Act-As-Org"];
            }
        }
    }
    return config;
});

// Response Interceptor for Global Error Handling + silent token refresh
apiClient.interceptors.response.use(
    (response: AxiosResponse) => response,
    async (error: any) => {
        // Suppress intentional abort cancellations and expected 401 unauthenticated checks
        if (axios.isCancel(error) || error?.name === "CanceledError" || error?.code === "ERR_CANCELED") {
            return Promise.reject(error);
        }

        const original: RetriableConfig | undefined = error?.config;
        const requestPath: string = original?.url || "";
        const isAuthPath = NO_REFRESH_PATHS.some((path) => requestPath.includes(path));

        if (error.response?.status === 401 && original && !original._retry && !isAuthPath) {
            original._retry = true;
            try {
                const token = await refreshAccessToken();
                if (token && original.headers) {
                    original.headers["Authorization"] = `Bearer ${token}`;
                    return apiClient(original);
                }
            } catch {
                // fall through to rejection below
            }
        }

        if (error.response?.status !== 401) {
            console.error("API Error:", error.response?.data || error.message);
        }
        return Promise.reject(error);
    }
);

export default apiClient;
