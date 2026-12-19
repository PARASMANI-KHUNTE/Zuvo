import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { Platform } from 'react-native';
import api, { refreshAccessToken } from '../utils/api';
import { GATEWAY_URL } from '../utils/config';

const getRealtimeUrl = () => {
    const envUrl = process.env.EXPO_PUBLIC_REALTIME_URL;
    if (envUrl) {
        const normalized = envUrl.replace(/\/+$/, '');
        if (Platform.OS === 'android') {
            return normalized.replace(/^(https?:\/\/)(?:localhost|127\.0\.0\.1)(:\d+)?$/i, '$110.0.2.2$2');
        }
        return normalized;
    }
    return GATEWAY_URL;
};

const SOCKET_URL = getRealtimeUrl();

interface SocketContextType {
    socket: Socket | null;
    isConnected: boolean;
    unreadCount: number;
}

const SocketContext = createContext<SocketContextType>({ socket: null, isConnected: false, unreadCount: 0 });

export const useSocket = () => useContext(SocketContext);

export function SocketProvider({ children }: { children: React.ReactNode }) {
    const { accessToken, user } = useAuth();
    const [socket, setSocket] = useState<Socket | null>(null);
    const [isConnected, setIsConnected] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const connectionVersion = useRef(0);
    const lastAuthRefresh = useRef(0);
    const hasSocketCountRef = useRef(false);
    const userId = user?.id;
    const isBlockedStatus =
        user?.accountStatus === 'banned' ||
        user?.accountStatus === 'suspended' ||
        user?.accountStatus === 'deleted';

    const connectSocket = useCallback((token: string) => {
        const version = ++connectionVersion.current;
        console.log(`[Socket] Connecting v${version}...`);

        const newSocket = io(SOCKET_URL, {
            auth: { token },
            transports: ['websocket'],
            reconnection: true,
            reconnectionAttempts: 5,
            reconnectionDelay: 1000,
        });

        newSocket.on('connect', () => {
            if (version !== connectionVersion.current) {
                newSocket.disconnect();
                return;
            }
            console.log('[Socket] Connected');
            setIsConnected(true);
        });

        newSocket.on('disconnect', (reason) => {
            if (version === connectionVersion.current) {
                console.log('[Socket] Disconnected:', reason);
                setIsConnected(false);
            }
        });

        newSocket.on('connect_error', (err) => {
            if (version !== connectionVersion.current) return;
            console.error('[Socket] Connection error:', err.message);
            if (err.message === 'Authentication required' || err.message === 'Invalid or expired token') {
                newSocket.disconnect();
                const now = Date.now();
                if (now - lastAuthRefresh.current > 10000) {
                    lastAuthRefresh.current = now;
                    refreshAccessToken().catch(() => {});
                }
            }
        });

        newSocket.on('notification', (data: any) => {
            console.log('[Socket] Notification received:', data);
            setUnreadCount(prev => prev + 1);
        });

        newSocket.on('notification_count', (data: any) => {
            hasSocketCountRef.current = true;
            setUnreadCount(Number(data?.count ?? data?.unreadCount ?? 0));
        });

        setSocket(newSocket);
        return newSocket;
    }, []);

    useEffect(() => {
        let s: Socket | null = null;
        let cancelled = false;

        if (!accessToken || !userId || isBlockedStatus) {
            hasSocketCountRef.current = false;
            setSocket((prev) => {
                if (prev) {
                    prev.removeAllListeners();
                    prev.disconnect();
                }
                return null;
            });
            setIsConnected(false);
            setUnreadCount(0);
            return;
        }

        hasSocketCountRef.current = false;
        api.get('/api/v1/notifications/unread-count')
            .then((res) => {
                if (cancelled || hasSocketCountRef.current) return;
                const count = Number(res.data?.unreadCount ?? res.data?.count ?? 0);
                setUnreadCount(Number.isFinite(count) ? count : 0);
            })
            .catch(() => {});

        s = connectSocket(accessToken);

        return () => {
            cancelled = true;
            if (s) {
                s.off('notification');
                s.off('notification_count');
                s.close();
            }
        };
    }, [accessToken, userId, isBlockedStatus, connectSocket]);

    return (
        <SocketContext.Provider value={{ socket, isConnected, unreadCount }}>
            {children}
        </SocketContext.Provider>
    );
}

export default SocketContext;
