"use client";
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from "react";
import apiClient, { refreshAccessToken, setActiveOrgContext } from "@/lib/api";
import { useToast } from "@/context/ToastContext";

interface User {
    _id?: string;
    id?: string; // Some APIs use id
    username?: string;
    email?: string;
    name?: string;
    avatar?: string;
    banner?: string;
    bio?: string;
    website?: string;
    location?: string;
    socials?: {
        twitter?: string;
        instagram?: string;
        github?: string;
    };
    isPrivate?: boolean;
    twoFactorEnabled?: boolean;
    role?: string;
    isVerified?: boolean;
    hasSetUsername?: boolean;
    accountStatus?: "active" | "deactivated" | "pending_deletion" | "deleted" | string;
    workspaceConfig?: {
        activePresetId?: string;
        enabledModules?: string[];
        pinnedNav?: string[];
        homeWidgets?: Record<string, boolean | undefined>;
        onboardingCompletedModules?: boolean;
    };
    savedPresets?: any[];
    uiPreferences?: {
        theme?: {
            presetId?: string;
            mode?: "dark" | "light";
            accentHex?: string | null;
            density?: "compact" | "comfortable";
            radius?: "sharp" | "rounded" | "pill";
            fontScale?: "sm" | "md" | "lg";
            contrastForeground?: string;
        };
    };
}

interface AuthContextType {
    user: User | null;
    loading: boolean;
    isAuthenticated: boolean;
    accessToken: string | null;
    setUser: (user: User | null) => void;
    login: (userData: User, token: string) => void;
    logout: () => void;
    checkAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const normalizeAuthUser = (raw: User | null): User | null => {
    if (!raw) return null;
    const resolvedId = raw._id || raw.id;
    return { ...raw, ...(resolvedId ? { id: resolvedId, _id: resolvedId } : {}) };
};

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const { toast } = useToast();
    // Keep a ref so the axios interceptor always sees the latest token
    const tokenRef = useRef<string | null>(null);
    const authPromiseRef = useRef<Promise<void> | null>(null);

    // Wire the token into every outgoing request
    useEffect(() => {
        const interceptor = apiClient.interceptors.request.use(config => {
            const token = tokenRef.current;
            if (token && config.headers) {
                config.headers["Authorization"] = `Bearer ${token}`;
            }
            return config;
        });
        return () => apiClient.interceptors.request.eject(interceptor);
    }, []);

    // Keep the in-memory token in sync with the silent refresh performed by
    // the API client's 401 interceptor (also triggers a socket reconnect).
    useEffect(() => {
        const onRefreshed = (event: Event) => {
            const token = (event as CustomEvent<{ accessToken: string }>).detail.accessToken;
            tokenRef.current = token;
            setAccessToken(token);
        };
        const onExpired = () => {
            tokenRef.current = null;
            setAccessToken(null);
            setUser(null);
        };
        window.addEventListener("zuvo:token-refreshed", onRefreshed);
        window.addEventListener("zuvo:session-expired", onExpired);
        return () => {
            window.removeEventListener("zuvo:token-refreshed", onRefreshed);
            window.removeEventListener("zuvo:session-expired", onExpired);
        };
    }, []);

    const checkAuth = useCallback(async () => {
        // Prevent strictly concurrent checkAuth calls (e.g. React Strict Mode double-mounts)
        if (authPromiseRef.current) return authPromiseRef.current;

        const executeAuth = async () => {
            try {
                setLoading(true);
                // Try to refresh first (uses single-flight lock to avoid 409 Concurrent refresh)
                const refreshedToken = await refreshAccessToken();
                if (refreshedToken) {
                    tokenRef.current = refreshedToken;
                    setAccessToken(refreshedToken);

                    const meRes = await apiClient.get("/auth/me", {
                        headers: { "Cache-Control": "no-cache" }
                    });
                    if (meRes.data.success && meRes.data.data) {
                        setUser(normalizeAuthUser(meRes.data.data));
                    } else {
                        setUser(null);
                        tokenRef.current = null;
                        setAccessToken(null);
                    }
                } else {
                    setUser(null);
                    tokenRef.current = null;
                    setAccessToken(null);
                }
            } catch (err: any) {
                if (err.response?.status !== 401) {
                    toast(err.response?.data?.message || "Authentication error", "error");
                }
                setUser(null);
                tokenRef.current = null;
                setAccessToken(null);
            } finally {
                setLoading(false);
                authPromiseRef.current = null; // Free the lock
            }
        };

        authPromiseRef.current = executeAuth();
        return authPromiseRef.current;
    }, [toast]);

    const login = (userData: User, token: string) => {
        tokenRef.current = token;
        setAccessToken(token);
        setUser(normalizeAuthUser(userData));
    };

    const logout = async () => {
        try {
            await apiClient.post("/auth/logout");
        } catch { /* ignore */ }
        tokenRef.current = null;
        setAccessToken(null);
        setUser(null);
        setActiveOrgContext(null, null);
        if (typeof window !== "undefined") {
            try {
                window.localStorage.removeItem("zuvo_workspace_config_v1");
                window.localStorage.removeItem("zuvo_app_theme_v1");
            } catch { /* ignore */ }
        }
    };

    useEffect(() => {
        checkAuth();
    }, [checkAuth]);

    return (
        <AuthContext.Provider value={{
            user,
            loading,
            isAuthenticated: !!user,
            accessToken,
            setUser: (next) => setUser(normalizeAuthUser(next)),
            login,
            logout,
            checkAuth
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}
