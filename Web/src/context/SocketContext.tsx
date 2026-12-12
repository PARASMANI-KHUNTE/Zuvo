"use client";
import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";
import { refreshAccessToken } from "@/lib/api";

const SOCKET_URL = process.env.NEXT_PUBLIC_REALTIME_URL || "http://localhost:5000";

interface SocketContextType {
    socket: Socket | null;
    isConnected: boolean;
}

const SocketContext = createContext<SocketContextType>({ socket: null, isConnected: false });

export const useSocket = () => useContext(SocketContext);

export function SocketProvider({ children }: { children: React.ReactNode }) {
    const { accessToken, user } = useAuth();
    const { toast } = useToast();
    const [socket, setSocket] = useState<Socket | null>(null);
    const [isConnected, setIsConnected] = useState(false);
    const socketRef = useRef<Socket | null>(null);
    const connectionVersion = useRef(0);
    const lastAuthRefresh = useRef(0);

    const connectSocket = useCallback((token: string) => {
        const version = ++connectionVersion.current;

        const newSocket = io(SOCKET_URL, {
            auth: { token },
            transports: ["websocket"],
            reconnection: true,
            reconnectionAttempts: 5,
            reconnectionDelay: 1000,
        });

        newSocket.on("connect", () => {
            if (version !== connectionVersion.current) {
                newSocket.disconnect();
                return;
            }
            setIsConnected(true);
        });

        newSocket.on("disconnect", (reason) => {
            if (version === connectionVersion.current) {
                setIsConnected(false);
            }
        });

        newSocket.on("connect_error", (err) => {
            if (err.message === "Authentication required" || err.message === "Invalid or expired token") {
                // Exchange the refresh cookie for a new access token. The refreshed
                // token updates AuthContext.accessToken, which re-runs the effect
                // below and reconnects with valid credentials.
                newSocket.disconnect();
                const now = Date.now();
                if (now - lastAuthRefresh.current > 10000) {
                    lastAuthRefresh.current = now;
                    refreshAccessToken();
                }
            }
        });

        newSocket.on("notification", (data: any) => {
            toast(data.content || "New notification received", "notification");
        });

        socketRef.current = newSocket;
        setSocket(newSocket);
        return newSocket;
    }, [toast]);

    const userId = user?._id || user?.id || null;
    const accountStatus = user?.accountStatus || "active";
    const isBlockedStatus = Boolean(user?.accountStatus && user.accountStatus !== "active");

    useEffect(() => {
        if (!accessToken || !userId || isBlockedStatus) {
            if (socketRef.current) {
                socketRef.current.removeAllListeners();
                socketRef.current.disconnect();
                socketRef.current = null;
                setSocket(null);
                setIsConnected(false);
            }
            return;
        }

        const s = connectSocket(accessToken);

        return () => {
            s.off("notification");
            s.disconnect();
            if (socketRef.current === s) {
                socketRef.current = null;
                setSocket(null);
            }
        };
    }, [accessToken, userId, accountStatus, isBlockedStatus, connectSocket]);

    return (
        <SocketContext.Provider value={{ socket, isConnected }}>
            {children}
        </SocketContext.Provider>
    );
}
