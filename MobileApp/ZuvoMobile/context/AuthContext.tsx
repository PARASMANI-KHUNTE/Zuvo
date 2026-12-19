import React, { createContext, useContext, useEffect, useState } from 'react';
import { jwtDecode } from 'jwt-decode';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearTokens, onSessionExpired, onTokenRefreshed, setActiveOrgContext, storeTokens, default as api } from '../utils/api';
import { getAccessToken, getRefreshToken } from '../utils/tokenStorage';

interface User {
    id: string;
    name?: string;
    username?: string;
    email: string;
    role?: string;
    avatar?: string | null;
    banner?: string | null;
    bio?: string;
    website?: string;
    location?: string;
    isPrivate?: boolean;
    hasSetUsername?: boolean;
    accountStatus?: string;
    workspaceConfig?: {
        activePresetId?: string;
        enabledModules?: string[];
        pinnedNav?: string[];
        homeWidgets?: Record<string, boolean>;
        onboardingCompletedModules?: boolean;
    };
    savedPresets?: any[];
    uiPreferences?: {
        theme?: {
            presetId?: string;
            mode?: 'dark' | 'light';
            accentHex?: string | null;
            density?: 'compact' | 'comfortable';
            radius?: 'sharp' | 'rounded' | 'pill';
            fontScale?: 'sm' | 'md' | 'lg';
            contrastForeground?: string;
        };
    };
}

/**
 * Normalizes the different user shapes returned by auth endpoints (login
 * returns `id`, MongoDB documents use `_id`) into the mobile User model.
 */
const normalizeUser = (raw: any, fallbackId = 'user_id'): User => ({
    id: raw?.id || raw?._id || fallbackId,
    email: raw?.email || '',
    name: raw?.name || raw?.username || 'User',
    username: raw?.username,
    role: raw?.role,
    avatar: raw?.avatar,
    banner: raw?.banner,
    bio: raw?.bio,
    website: raw?.website,
    location: raw?.location,
    isPrivate: raw?.isPrivate,
    hasSetUsername: raw?.hasSetUsername,
    accountStatus: raw?.accountStatus,
    workspaceConfig: raw?.workspaceConfig,
    savedPresets: raw?.savedPresets,
    uiPreferences: raw?.uiPreferences,
});

interface AuthContextType {
    user: User | null;
    accessToken: string | null;
    isLoading: boolean;
    login: (token: string, userData?: any, refreshToken?: string) => Promise<void>;
    logout: () => Promise<void>;
    refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        loadToken();
    }, []);

    // Refresh failed somewhere in the API layer: the user must sign in again.
    useEffect(() => {
        return onSessionExpired(() => {
            setAccessToken(null);
            setUser(null);
        });
    }, []);

    // Keep SocketContext synchronized when axios refreshes the access token.
    useEffect(() => {
        return onTokenRefreshed((token) => {
            setAccessToken(token);
        });
    }, []);

    const loadToken = async () => {
        try {
            const token = await getAccessToken();
            if (token) {
                setAccessToken(token);
                // Decode the JWT for an immediate session while the profile
                // request fills in username/avatar from the auth service.
                let decodedUser = normalizeUser(undefined);
                try {
                    decodedUser = normalizeUser(jwtDecode(token));
                    setUser(decodedUser);
                } catch (e) {
                    console.error("[AuthContext] Failed to decode token", e);
                    await clearTokens();
                    setAccessToken(null);
                    setUser(null);
                    return;
                }

                try {
                    const res = await api.get('/api/v1/auth/me');
                    if (res.data?.data) {
                        setUser(normalizeUser(res.data.data, decodedUser.id));
                    }
                } catch (e) {
                    // Offline or expired session: keep the decoded profile.
                    console.warn('[AuthContext] Could not hydrate user profile', e);
                }
            }
        } catch (error) {
            console.error('[AuthContext] Error loading token:', error);
        } finally {
            setIsLoading(false);
        }
    };

    const login = async (token: string, userData?: any, refreshToken?: string) => {
        await storeTokens(token, refreshToken);
        setAccessToken(token);

        if (userData) {
            setUser(normalizeUser(userData));
            return;
        }

        // Token-only sign-in (OAuth callback / registration): decode now and
        // hydrate the full profile from the auth service.
        let decodedUser = normalizeUser(undefined);
        try {
            decodedUser = normalizeUser(jwtDecode(token));
            setUser(decodedUser);
        } catch {
            setUser(decodedUser);
        }

        try {
            const res = await api.get('/api/v1/auth/me');
            if (res.data?.data) {
                setUser(normalizeUser(res.data.data, decodedUser.id));
            }
        } catch {
            // Keep the decoded profile if the profile request fails.
        }
    };

    const refreshUser = async () => {
        try {
            const res = await api.get('/api/v1/auth/me');
            if (res.data?.data) {
                setUser(prev => normalizeUser(res.data.data, prev?.id || 'user_id'));
            }
        } catch {
            // Ignore transient refresh failures
        }
    };

    const logout = async () => {
        // Best effort: revoke the refresh session server-side before clearing local state.
        try {
            const refreshToken = await getRefreshToken();
            await api.post('/api/v1/auth/logout', refreshToken ? { refreshToken } : {});
        } catch {
            // Session may already be invalid; local sign-out still proceeds.
        }
        await clearTokens();
        setActiveOrgContext(null, null);
        await Promise.all([
            AsyncStorage.removeItem('zuvo_mobile_workspace_v1'),
            AsyncStorage.removeItem('zuvo_mobile_app_theme'),
        ]).catch(() => {});
        setAccessToken(null);
        setUser(null);
    };

    return (
        <AuthContext.Provider value={{ user, accessToken, isLoading, login, logout, refreshUser }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
