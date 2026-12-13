"use client";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import apiClient from "@/lib/api";
import { ChatTheme } from "@/lib/chatThemes";

export interface MessageReaction {
    emoji: string;
    userId: string;
    createdAt?: string;
}

export interface Message {
    _id?: string;
    tempId?: string;
    conversationId?: string;
    senderId: string;
    receiverId: string;
    sender?: Participant;
    messageType?: "text" | "media" | "voice" | "system";
    content: string;
    attachments: any[];
    replyToMessageId?: string | null;
    replyPreview?: {
        content?: string;
        senderName?: string;
        messageType?: string;
    };
    reactions?: MessageReaction[];
    voiceMeta?: {
        durationSec?: number;
        waveform?: number[];
    };
    systemEvent?: any;
    createdAt: string;
    status?: "sending" | "delivered" | "read";
}

export interface Participant {
    _id: string;
    id?: string;
    name: string;
    avatar: string;
    username?: string;
}

export interface Conversation {
    _id: string;
    participants: Participant[];
    isGroup: boolean;
    groupName?: string;
    theme?: ChatTheme;
    lastMessage?: {
        content: string;
        createdAt: string;
    };
    updatedAt: string;
}

export const useChat = (conversationId?: string) => {
    const { user } = useAuth();
    const { socket, isConnected } = useSocket();
    const [messages, setMessages] = useState<Message[]>([]);
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [loading, setLoading] = useState(false);
    const [isTyping, setIsTyping] = useState(false);

    // Fetch conversations list
    const fetchConversations = useCallback(async () => {
        try {
            const res = await apiClient.get("/chat/conversations");
            if (res.data.success) {
                setConversations(res.data.data);
            }
        } catch (err) {
            console.error("Failed to fetch conversations", err);
        }
    }, []);

    useEffect(() => {
        if (user) {
            fetchConversations();
        }
    }, [user, fetchConversations]);

    // Join room when conversation changes and leave on switch/unmount
    useEffect(() => {
        if (socket && isConnected && conversationId) {
            socket.emit("chat:join", conversationId);
            return () => {
                socket.emit("chat:leave", conversationId);
            };
        }
    }, [socket, isConnected, conversationId]);

    // Fetch initial messages for active conversation
    useEffect(() => {
        if (!conversationId || !user) return;
        const fetchMessages = async () => {
            setLoading(true);
            try {
                const res = await apiClient.get(`/chat/messages/${conversationId}`);
                if (res.data.success) {
                    setMessages(res.data.data);
                }
            } catch (err) {
                console.error("Failed to fetch messages", err);
            } finally {
                setLoading(false);
            }
        };
        fetchMessages();
    }, [conversationId, user]);

    // Socket listeners for chat-specific events
    useEffect(() => {
        if (!socket || !isConnected) return;

        const handleNewMessage = (message: Message) => {
            // Update messages list if it's the active conversation
            if (message.conversationId === conversationId || message.receiverId === conversationId) {
                setMessages((prev) => {
                    const existingIdx = prev.findIndex(
                        (m) => (m._id && m._id === message._id) || (m.tempId && (m.tempId === message._id || m.tempId === message.tempId))
                    );
                    if (existingIdx !== -1) {
                        const updated = [...prev];
                        updated[existingIdx] = { ...message, status: "delivered" };
                        return updated;
                    }
                    return [...prev, { ...message, status: "delivered" }];
                });
            }

            // Always refresh conversations list to update lastMessage/order
            fetchConversations();
        };

        const handleTyping = ({ conversationId: incomingConvId, userId: typingUserId, isTyping: typingStatus }: { conversationId?: string, userId: string, isTyping: boolean }) => {
            if (incomingConvId && incomingConvId !== conversationId) return;
            if (typingUserId !== (user?.id || user?._id)) {
                setIsTyping(typingStatus);
            }
        };

        const handleThemeUpdated = (payload: { conversationId?: string; theme?: ChatTheme }) => {
            if (!payload?.conversationId || !payload?.theme) return;
            setConversations((prev) =>
                prev.map((c) => (c._id === payload.conversationId ? { ...c, theme: payload.theme } : c))
            );
        };

        const handleReaction = (payload: { conversationId?: string; messageId?: string; reactions?: MessageReaction[] }) => {
            if (!payload?.messageId || (payload.conversationId && payload.conversationId !== conversationId)) return;
            setMessages((prev) =>
                prev.map((m) => (m._id === payload.messageId ? { ...m, reactions: payload.reactions || [] } : m))
            );
        };

        socket.on("chat:message", handleNewMessage);
        socket.on("chat:typing", handleTyping);
        socket.on("chat:theme_updated", handleThemeUpdated);
        socket.on("chat:reaction", handleReaction);

        return () => {
            socket.off("chat:message", handleNewMessage);
            socket.off("chat:typing", handleTyping);
            socket.off("chat:theme_updated", handleThemeUpdated);
            socket.off("chat:reaction", handleReaction);
        };
    }, [socket, isConnected, conversationId, fetchConversations, user]);

    const sendMessage = useCallback(
        async (
            content: string,
            attachments: any[] = [],
            options?: {
                messageType?: "text" | "media" | "voice";
                replyToMessageId?: string | null;
                replyPreview?: { content?: string; senderName?: string; messageType?: string };
                voiceMeta?: { durationSec?: number; waveform?: number[] };
            }
        ) => {
            if (!conversationId || !user) return;
            if (!content.trim() && attachments.length === 0) return;

            const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2)}`;
            const myId = user.id || user._id || "";
            const resolvedType =
                options?.messageType ||
                (attachments.some((a) => a?.fileType === "audio") ? "voice" : attachments.length > 0 && !content.trim() ? "media" : "text");

            const optimisticMsg: Message = {
                tempId,
                senderId: myId,
                receiverId: conversationId, // Fallback for legacy
                conversationId,
                sender: {
                    _id: myId,
                    id: myId,
                    name: user.name || user.username || "Me",
                    username: user.username,
                    avatar: user.avatar || ""
                },
                messageType: resolvedType,
                content,
                attachments,
                ...(options?.replyToMessageId ? { replyToMessageId: options.replyToMessageId, replyPreview: options.replyPreview } : {}),
                ...(options?.voiceMeta ? { voiceMeta: options.voiceMeta } : {}),
                reactions: [],
                createdAt: new Date().toISOString(),
                status: "sending"
            };

            setMessages((prev) => [...prev, optimisticMsg]);

            if (socket && isConnected) {
                socket.emit("chat:message", {
                    conversationId,
                    content,
                    attachments,
                    tempId,
                    messageType: resolvedType,
                    ...(options?.replyToMessageId ? { replyToMessageId: options.replyToMessageId, replyPreview: options.replyPreview } : {}),
                    ...(options?.voiceMeta ? { voiceMeta: options.voiceMeta } : {}),
                });
                return;
            }

            // HTTP fallback when socket is unavailable
            try {
                const res = await apiClient.post("/chat/message", {
                    conversationId,
                    content,
                    attachments,
                    messageType: resolvedType,
                    ...(options?.replyToMessageId ? { replyToMessageId: options.replyToMessageId } : {}),
                    ...(options?.voiceMeta ? { voiceMeta: options.voiceMeta } : {}),
                });
                const saved = res.data?.data;
                if (saved) {
                    setMessages((prev) => prev.map(m => (m.tempId === tempId ? { ...saved, status: "delivered" } : m)));
                }
            } catch (err) {
                console.error("Failed HTTP fallback send", err);
            }
        },
        [socket, isConnected, conversationId, user]
    );

    const updateChatTheme = useCallback(async (targetConvId: string, themePatch: Partial<ChatTheme>) => {
        const res = await apiClient.put(`/chat/conversations/${targetConvId}/theme`, themePatch);
        const data = res.data?.data;
        if (data?.theme) {
            setConversations((prev) =>
                prev.map((c) => (c._id === targetConvId ? { ...c, theme: data.theme } : c))
            );
        }
        if (data?.systemMessage && targetConvId === conversationId) {
            setMessages((prev) =>
                prev.some((m) => m._id === data.systemMessage._id) ? prev : [...prev, data.systemMessage]
            );
        }
        return data;
    }, [conversationId]);

    const toggleReaction = useCallback(async (messageId: string, emoji: string) => {
        const myId = String(user?.id || user?._id || "");
        setMessages((prev) =>
            prev.map((m) => {
                if (m._id !== messageId) return m;
                const current = Array.isArray(m.reactions) ? m.reactions : [];
                const mine = current.find((r) => String(r.userId) === myId);
                const next = current.filter((r) => String(r.userId) !== myId);
                if (!mine || mine.emoji !== emoji) {
                    next.push({ emoji, userId: myId });
                }
                return { ...m, reactions: next };
            })
        );
        try {
            const res = await apiClient.post(`/chat/messages/${messageId}/react`, { emoji });
            const synced = res.data?.data?.reactions;
            if (Array.isArray(synced)) {
                setMessages((prev) =>
                    prev.map((m) => (m._id === messageId ? { ...m, reactions: synced } : m))
                );
            }
        } catch (err) {
            console.error("Failed to toggle reaction", err);
        }
    }, [user]);

    const sendTyping = useCallback((typing: boolean) => {
        if (socket && conversationId) {
            socket.emit("chat:typing", { conversationId, isTyping: typing });
        }
    }, [socket, conversationId]);

    return {
        messages,
        conversations,
        loading,
        isTyping,
        sendMessage,
        sendTyping,
        updateChatTheme,
        toggleReaction,
        refreshConversations: fetchConversations
    };
};
