"use client";
import React, { useState, useEffect } from "react";
import { X, Search, UserPlus, UserMinus, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import Image from "next/image";
import { safeImageSrc } from "@/lib/media";

interface User {
    id: string;
    _id?: string;
    username: string;
    name: string;
    avatar?: string;
    bio?: string;
    isFollowing: boolean;
    followStatus?: "following" | "requested" | "none" | string;
}

interface UserListModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    userId: string;
    type: "followers" | "following";
}

export default function UserListModal({ isOpen, onClose, title, userId, type }: UserListModalProps) {
    const { user: currentUser } = useAuth();
    const { toast } = useToast();
    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
    const [requestedIds, setRequestedIds] = useState<Set<string>>(new Set());

    const fetchUsers = React.useCallback(async (signal?: AbortSignal) => {
        try {
            setLoading(true);
            const res = await apiClient.get(`/interactions/relationships/${userId}/${type}`, { signal });
            setUsers(res.data.data);
            // Track following state locally for instant UI updates
            const following = new Set<string>();
            const requested = new Set<string>();
            res.data.data.forEach((u: User) => {
                const uid = u.id || u._id || "";
                if (!uid) return;
                if (u.followStatus === "requested") requested.add(uid);
                else if (u.isFollowing || u.followStatus === "following") following.add(uid);
            });
            setFollowingIds(following);
            setRequestedIds(requested);
        } catch (err: any) {
            if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
            console.error(`Failed to fetch ${type}`, err);
            toast(`Failed to load ${type}`, "error");
        } finally {
            setLoading(false);
        }
    }, [userId, type, toast]);

    useEffect(() => {
        if (!isOpen) return;
        const abortController = new AbortController();
        fetchUsers(abortController.signal);
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            abortController.abort();
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [isOpen, fetchUsers, onClose]);

    const handleToggleFollow = async (targetUser: User) => {
        const targetId = targetUser.id || targetUser._id;
        if (!targetId || targetId === currentUser?.id || targetId === currentUser?._id) return;

        const isCurrentlyFollowing = followingIds.has(targetId);
        const isCurrentlyRequested = requestedIds.has(targetId);
        const wasActive = isCurrentlyFollowing || isCurrentlyRequested;

        setFollowingIds(prev => {
            const next = new Set(prev);
            if (isCurrentlyFollowing) next.delete(targetId);
            return next;
        });
        setRequestedIds(prev => {
            const next = new Set(prev);
            if (isCurrentlyRequested) next.delete(targetId);
            return next;
        });

        try {
            const res = await apiClient.post("/interactions/follow", { userId: targetId });
            if (res.data.success) {
                const status = res.data.status;
                setFollowingIds(prev => {
                    const next = new Set(prev);
                    if (status === "following") next.add(targetId);
                    else next.delete(targetId);
                    return next;
                });
                setRequestedIds(prev => {
                    const next = new Set(prev);
                    if (status === "requested") next.add(targetId);
                    else next.delete(targetId);
                    return next;
                });
                const label = status === "requested"
                    ? `Requested ${targetUser.username}`
                    : status === "following"
                        ? `Followed ${targetUser.username}`
                        : `Unfollowed ${targetUser.username}`;
                toast(label, "success");
            }
        } catch (err) {
            console.error("Follow toggle failed", err);
            toast("Action failed. Please try again.", "error");
            setFollowingIds(prev => {
                const next = new Set(prev);
                if (isCurrentlyFollowing) next.add(targetId);
                else next.delete(targetId);
                return next;
            });
            setRequestedIds(prev => {
                const next = new Set(prev);
                if (isCurrentlyRequested) next.add(targetId);
                else next.delete(targetId);
                return next;
            });
            void wasActive;
        }
    };

    const filteredUsers = users.filter(u =>
        u.username.toLowerCase().includes(search.toLowerCase()) ||
        u.name.toLowerCase().includes(search.toLowerCase())
    );

    const fallbackAvatar = (seed: string) => `https://api.dicebear.com/7.x/avataaars/svg?seed=${seed}`;

    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        className="absolute inset-0 bg-black/60 backdrop-blur-md"
                    />

                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        className="relative w-full max-w-md glass-panel border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
                    >
                        {/* Header */}
                        <div className="p-6 border-b border-white/5 flex items-center justify-between">
                            <h2 className="text-xl font-black text-white tracking-tight">{title}</h2>
                            <button type="button" onClick={onClose} aria-label={`Close ${title} modal`} className="p-2 hover:bg-white/5 rounded-full transition-colors text-slate-400 hover:text-white">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Search */}
                        <div className="p-4 border-b border-white/5">
                            <div className="relative group">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 group-focus-within:text-primary transition-colors" />
                                <input
                                    type="text"
                                    placeholder="Search users..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    className="w-full bg-slate-900/50 border border-white/5 rounded-xl py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-primary/50 transition-all text-white"
                                />
                            </div>
                        </div>

                        {/* List */}
                        <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
                            {loading ? (
                                <div className="flex flex-col items-center justify-center py-20 space-y-4">
                                    <Loader2 className="w-8 h-8 text-primary animate-spin" />
                                    <p className="text-slate-500 text-sm font-medium">Loading users...</p>
                                </div>
                            ) : filteredUsers.length > 0 ? (
                                filteredUsers.map((u) => {
                                    const uid = u.id || u._id || "";
                                    const isSelf = uid === currentUser?.id || uid === currentUser?._id;
                                    const isFollowing = followingIds.has(uid);
                                    const isRequested = requestedIds.has(uid);

                                    return (
                                        <div key={uid} className="flex items-center justify-between p-3 rounded-2xl hover:bg-white/5 transition-colors group">
                                            <div className="flex items-center gap-3">
                                                <div className="w-11 h-11 rounded-xl overflow-hidden bg-slate-800 border border-white/5 shadow-lg group-hover:scale-105 transition-all relative">
                                                    <Image src={safeImageSrc(u.avatar, fallbackAvatar(u.username))} alt={u.username} fill unoptimized className="object-cover" />
                                                </div>
                                                <div className="flex flex-col min-w-0">
                                                    <span className="text-white font-bold text-sm truncate">{u.name}</span>
                                                    <span className="text-slate-500 text-xs font-medium">@{u.username}</span>
                                                </div>
                                            </div>

                                            {!isSelf && (
                                                <button
                                                    onClick={() => handleToggleFollow(u)}
                                                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-all active:scale-95 flex items-center gap-1 ${isFollowing || isRequested
                                                            ? "bg-slate-800 text-slate-300 hover:text-white"
                                                            : "bg-primary/10 text-primary hover:bg-primary/20"
                                                        }`}
                                                    title={isFollowing ? "Unfollow" : isRequested ? "Cancel Request" : "Follow"}
                                                >
                                                    {isFollowing ? (
                                                        <><UserMinus className="w-3.5 h-3.5" /> Unfollow</>
                                                    ) : isRequested ? (
                                                        <span>Requested</span>
                                                    ) : (
                                                        <><UserPlus className="w-3.5 h-3.5" /> Follow</>
                                                    )}
                                                </button>
                                            )}
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="py-20 text-center space-y-2">
                                    <p className="text-slate-500 font-medium">No users found</p>
                                    <p className="text-slate-700 text-xs">Try searching for someone else.</p>
                                </div>
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}
