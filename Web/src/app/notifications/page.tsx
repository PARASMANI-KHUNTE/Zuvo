"use client";
import React, { useState, useEffect } from "react";
import Image from "next/image";
import { Heart, UserPlus, MessageCircle, BellRing, Settings, Check, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import apiClient from "@/lib/api";
import { safeImageSrc } from "@/lib/media";

type NotificationType = "LIKE" | "FOLLOW" | "COMMENT" | "SYSTEM";

interface NotificationItem {
    _id: string;
    type: NotificationType;
    actor?: { id?: string; name: string; username: string; avatar: string };
    targetId?: string;
    content?: string;
    createdAt: string;
    isRead: boolean;
}

interface FollowRequest {
    id: string;
    followerId: string;
    user: {
        name: string;
        username: string;
        avatar: string;
    };
    createdAt: string;
}

export default function NotificationsPage() {
    const router = useRouter();
    const { isAuthenticated, loading: authLoading, user } = useAuth();
    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<"ALL" | "LIKE" | "FOLLOW" | "COMMENT">("ALL");
    const [followedActors, setFollowedActors] = useState<Record<string, "following" | "requested" | "none">>({});

    useEffect(() => {
        if (authLoading) return;
        if (!isAuthenticated) {
            router.push("/auth/login");
            return;
        }

        const abortController = new AbortController();
        const myId = user?._id || user?.id;
        const tasks: Promise<any>[] = [
            fetchNotifications(1, abortController.signal),
            fetchFollowRequests(abortController.signal),
        ];
        if (myId) {
            tasks.push(
                apiClient.get(`/interactions/relationships/${myId}/following?limit=1000`, { signal: abortController.signal })
                    .then((res) => {
                        const rows = res.data?.data || [];
                        const map: Record<string, "following" | "requested" | "none"> = {};
                        for (const r of rows) {
                            const uid = r.id || r._id;
                            if (uid) map[String(uid)] = "following";
                        }
                        setFollowedActors(prev => ({ ...map, ...prev }));
                    })
                    .catch(() => {})
            );
        }

        Promise.all(tasks)
            .catch(err => {
                if ((err as any)?.name === 'CanceledError' || (err as any)?.code === 'ERR_CANCELED') return;
                setError(err?.response?.data?.message || "Failed to load notifications")
            })
            .finally(() => setLoading(false));

        return () => abortController.abort();
    }, [authLoading, isAuthenticated, router, user?._id, user?.id]);

    const fetchFollowRequests = async (signal?: AbortSignal) => {
        try {
            const res = await apiClient.get("/interactions/relationships/requests", { signal });
            if (res.data.success) {
                setFollowRequests(res.data.data);
            }
        } catch (err: any) {
            if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
            console.error("Failed to fetch follow requests", err);
        }
    };

    const fetchNotifications = async (pageNum: number = 1, signal?: AbortSignal) => {
        if (pageNum > 1) setLoadingMore(true);
        try {
            const res = await apiClient.get(`/notifications?page=${pageNum}&limit=20`, { signal });
            if (res.data.success) {
                const incoming: NotificationItem[] = res.data.data || [];
                setNotifications(prev => (pageNum === 1 ? incoming : [...prev, ...incoming]));
                setPage(pageNum);
                setHasMore(Boolean(res.data?.pagination?.hasMore));
            }
        } catch (err: any) {
            if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
            console.error("Failed to fetch notifications", err);
        } finally {
            setLoadingMore(false);
        }
    };

    const markAllRead = async () => {
        try {
            const res = await apiClient.patch("/notifications/read-all");
            setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
            const count = Number(res.data?.unreadCount ?? 0);
            window.dispatchEvent(new CustomEvent("zuvo:unread-count", { detail: Number.isFinite(count) ? count : 0 }));
        } catch (err) {
            console.error("Failed to mark all as read", err);
        }
    };

    const markAsRead = async (id: string) => {
        try {
            const res = await apiClient.patch(`/notifications/${id}/read`);
            setNotifications(prev => {
                const next = prev.map(n => n._id === id ? { ...n, isRead: true } : n);
                const fallbackUnread = next.filter(n => !n.isRead).length;
                const count = Number(res.data?.unreadCount ?? fallbackUnread);
                window.dispatchEvent(new CustomEvent("zuvo:unread-count", { detail: Number.isFinite(count) ? count : fallbackUnread }));
                return next;
            });
        } catch (err) {
            console.error("Failed to mark as read", err);
        }
    };

    const handleFollowRequest = async (requestId: string, action: "accept" | "reject") => {
        try {
            const res = await apiClient.put(`/interactions/relationships/requests/${requestId}/${action}`);
            if (res.data.success) {
                setFollowRequests(prev => prev.filter(r => r.id !== requestId));
            }
        } catch (err) {
            console.error(`Failed to ${action} follow request`, err);
        }
    };

    const handleFollowBack = async (e: React.MouseEvent, notif: NotificationItem) => {
        e.stopPropagation();
        const actorId = notif.actor?.id;
        if (!actorId || (followedActors[actorId] && followedActors[actorId] !== "none")) return;

        setFollowedActors(prev => ({ ...prev, [actorId]: "following" }));
        try {
            const res = await apiClient.post("/interactions/follow", { userId: actorId });
            const status = (res.data?.status || "following") as "following" | "requested" | "none";
            setFollowedActors(prev => ({ ...prev, [actorId]: status }));
        } catch (err) {
            setFollowedActors(prev => ({ ...prev, [actorId]: "none" }));
            console.error("Failed to follow back", err);
        }
    };

    const handleNotificationClick = (notif: NotificationItem) => {
        if (!notif.isRead) {
            markAsRead(notif._id);
        }
        if ((notif.type === "LIKE" || notif.type === "COMMENT") && notif.targetId) {
            router.push(`/post/${notif.targetId}`);
        } else if (notif.actor?.username) {
            router.push(`/profile/${notif.actor.username}`);
        }
    };

    const FILTERS = [
        { id: "ALL", label: "All" },
        { id: "LIKE", label: "Likes" },
        { id: "FOLLOW", label: "Follows" },
        { id: "COMMENT", label: "Comments" },
    ] as const;

    const visibleNotifications = filter === "ALL"
        ? notifications
        : notifications.filter(notif => notif.type === filter);

    const getIcon = (type: NotificationType) => {
        switch (type) {
            case "LIKE": return <Heart className="w-5 h-5 text-rose-500 fill-rose-500" />;
            case "FOLLOW": return <UserPlus className="w-5 h-5 text-primary" />;
            case "COMMENT": return <MessageCircle className="w-5 h-5 text-blue-400" />;
            case "SYSTEM": return <BellRing className="w-5 h-5 text-amber-400" />;
            default: return <BellRing className="w-5 h-5 text-slate-400" />;
        }
    };

    const getMessage = (type: NotificationType, actorName: string) => {
        switch (type) {
            case "LIKE": return <><span className="font-bold text-slate-200">{actorName}</span> liked your post.</>;
            case "FOLLOW": return <><span className="font-bold text-slate-200">{actorName}</span> started following you.</>;
            case "COMMENT": return <><span className="font-bold text-slate-200">{actorName}</span> commented on your post.</>;
            case "SYSTEM": return <><span className="font-bold text-slate-200">{actorName}</span> sent an alert.</>;
            default: return <><span className="font-bold text-slate-200">{actorName}</span> sent a notification.</>;
        }
    }

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <p className="text-slate-400 font-medium">Loading notifications...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
                <p className="text-red-400 font-medium">{error}</p>
                <button onClick={() => { setLoading(true); setError(null); Promise.all([fetchNotifications(), fetchFollowRequests()]).finally(() => setLoading(false)); }} className="btn-primary px-6 py-2">
                    Retry
                </button>
            </div>
        );
    }

    return (
        <div className="w-full max-w-2xl mx-auto space-y-5">
            {/* Header */}
            <div className="flex items-center justify-between pb-1">
                <h1 className="text-lg font-bold text-white flex items-center gap-2">
                    <BellRing className="w-4 h-4 text-zinc-400" /> Notifications
                </h1>
                <div className="flex items-center gap-1.5">
                    <button
                        onClick={markAllRead}
                        title="Mark all as read"
                        className="p-1.5 hover:bg-white/[0.06] rounded-lg transition-colors text-zinc-400 hover:text-white"
                    >
                        <Check className="w-4 h-4" />
                    </button>
                    <button
                        title="Notification Settings"
                        onClick={() => router.push("/settings?tab=notifications")}
                        className="p-1.5 hover:bg-white/[0.06] rounded-lg transition-colors text-zinc-400 hover:text-white"
                    >
                        <Settings className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1.5">
                {FILTERS.map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => setFilter(tab.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                            filter === tab.id
                                ? "bg-white text-zinc-950 font-semibold"
                                : "bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-white"
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Follow Requests Section */}
            {followRequests.length > 0 && (
                <div className="space-y-3">
                    <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider px-1">Follow Requests</h2>
                    <div className="bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] rounded-xl overflow-hidden divide-y divide-white/[0.06]">
                        {followRequests.map((req) => (
                            <div key={req.id} className="p-4 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors">
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-800 border border-white/10 relative flex-shrink-0">
                                        <Image
                                            src={safeImageSrc(req.user?.avatar, "https://api.dicebear.com/7.x/avataaars/svg?seed=user")}
                                            alt={req.user?.name || "User"}
                                            fill
                                            unoptimized
                                            className="object-cover"
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-white truncate">{req.user?.name}</p>
                                        <p className="text-[11px] text-zinc-500 truncate">@{req.user?.username}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => handleFollowRequest(req.id, "accept")}
                                        className="btn-primary !text-xs !py-1 !px-3"
                                    >
                                        Accept
                                    </button>
                                    <button
                                        onClick={() => handleFollowRequest(req.id, "reject")}
                                        className="btn-secondary !text-xs !py-1 !px-3"
                                    >
                                        Reject
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Notification List Section */}
            <div className="space-y-3">
                <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider px-1">Recent Notifications</h2>
                <div className="bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] rounded-xl overflow-hidden divide-y divide-white/[0.06]">
                    {visibleNotifications.length > 0 ? (
                        visibleNotifications.map((notif) => (
                            <div
                                key={notif._id}
                                onClick={() => handleNotificationClick(notif)}
                                className={`p-4 flex items-start gap-3.5 transition-colors cursor-pointer hover:bg-white/[0.02] ${!notif.isRead ? 'bg-white/[0.03]' : ''}`}
                            >
                                {/* Icon Badge */}
                                <div className="flex-shrink-0 mt-0.5">
                                    {getIcon(notif.type)}
                                </div>

                                {/* Content */}
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 mb-1">
                                        <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-800 border border-white/10 relative flex-shrink-0">
                                            <Image
                                                src={safeImageSrc(notif.actor?.avatar, "https://api.dicebear.com/7.x/avataaars/svg?seed=user")}
                                                alt={notif.actor?.name || "User"}
                                                fill
                                                unoptimized
                                                className="object-cover"
                                            />
                                        </div>
                                        <p className="text-xs text-zinc-300">
                                            {getMessage(notif.type, notif.actor?.name || "System")}
                                        </p>
                                    </div>

                                    {notif.content && (
                                        <p className="text-zinc-400 text-xs mt-1 line-clamp-2">
                                            {notif.content}
                                        </p>
                                    )}

                                    <p className="text-[10px] text-zinc-600 font-medium mt-1.5">
                                        {formatDistanceToNow(new Date(notif.createdAt), { addSuffix: true })}
                                    </p>
                                </div>

                                {/* Optional Right Action */}
                                <div className="flex-shrink-0">
                                    {!notif.isRead && <div className="w-1.5 h-1.5 rounded-full bg-white mb-2 mx-auto" />}
                                    {notif.type === "FOLLOW" && notif.actor?.id && (
                                        <button
                                            onClick={(e) => handleFollowBack(e, notif)}
                                            disabled={Boolean(followedActors[notif.actor.id] && followedActors[notif.actor.id] !== "none")}
                                            className="btn-secondary !text-xs !py-1 !px-3 disabled:opacity-40"
                                        >
                                            {followedActors[notif.actor.id] === "following"
                                                ? "Following"
                                                : followedActors[notif.actor.id] === "requested"
                                                    ? "Requested"
                                                    : "Follow Back"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="p-12 text-center">
                            <BellRing className="w-10 h-10 text-zinc-600 mx-auto mb-3 opacity-30" />
                            <p className="text-zinc-400 font-medium text-xs">
                                {notifications.length > 0 ? "No notifications in this filter" : "No notifications yet"}
                            </p>
                            <p className="text-zinc-600 text-[11px] mt-1">When people interact with you, you&apos;ll see it here.</p>
                        </div>
                    )}
                </div>
            </div>

            {/* Pagination / End of list */}
            {hasMore ? (
                <div className="flex justify-center py-6">
                    <button
                        type="button"
                        onClick={() => fetchNotifications(page + 1)}
                        disabled={loadingMore}
                        className="btn-secondary !text-xs !px-5 !py-2 flex items-center gap-2"
                    >
                        {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Load More
                    </button>
                </div>
            ) : notifications.length > 0 ? (
                <div className="text-center py-8 text-slate-500 text-sm">
                    You&apos;re all caught up!
                </div>
            ) : null}
        </div>
    );
}
