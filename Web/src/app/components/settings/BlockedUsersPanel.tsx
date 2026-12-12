"use client";
import React, { useEffect, useState } from "react";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import apiClient from "@/lib/api";
import { safeImageSrc } from "@/lib/media";
import { useToast } from "@/context/ToastContext";

export default function BlockedUsersPanel() {
    const { toast } = useToast();
    const [items, setItems] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const loadSafetyList = async () => {
        setLoading(true);
        try {
            const res = await apiClient.get("/interactions/blocked");
            setItems(Array.isArray(res.data?.data) ? res.data.data : []);
        } catch {
            // Non-blocking
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadSafetyList();
    }, []);

    const handleUnblock = async (userId: string) => {
        try {
            await apiClient.post("/interactions/block", { userId });
            setItems((prev) => prev.filter((i) => String(i.following) !== String(userId)));
            toast("User unblocked", "success");
        } catch {
            toast("Failed to unblock user", "error");
        }
    };

    const handleUnmute = async (userId: string) => {
        try {
            await apiClient.post("/interactions/mute", { userId });
            setItems((prev) =>
                prev
                    .map((i) => (String(i.following) === String(userId) ? { ...i, muted: false } : i))
                    .filter((i) => i.status === "blocked" || i.muted)
            );
            toast("User unmuted", "info");
        } catch {
            toast("Failed to unmute user", "error");
        }
    };

    return (
        <div className="pt-6 border-t border-white/10 space-y-3">
            <div>
                <h3 className="text-sm font-semibold text-white">Blocked & Muted Accounts</h3>
                <p className="text-xs text-slate-400">Manage people you have blocked or muted from your feed.</p>
            </div>

            {loading ? (
                <div className="py-6 flex justify-center">
                    <Loader2 className="w-5 h-5 text-zinc-400 animate-spin" />
                </div>
            ) : items.length === 0 ? (
                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs text-zinc-400">
                    You have not blocked or muted any accounts.
                </div>
            ) : (
                <div className="space-y-2">
                    {items.map((entry) => {
                        const targetId = String(entry.following);
                        const profile = entry.user;
                        const isBlocked = entry.status === "blocked";
                        return (
                            <div key={entry._id || targetId} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-800 relative flex-shrink-0">
                                        <Image
                                            src={safeImageSrc(profile?.avatar, `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile?.username || targetId}`)}
                                            alt={profile?.username || "User"}
                                            fill
                                            unoptimized
                                            className="object-cover"
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-white truncate">
                                            {profile?.name || profile?.username || targetId}
                                        </p>
                                        <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
                                            {profile?.username && <span>@{profile.username}</span>}
                                            {isBlocked && <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">Blocked</span>}
                                            {entry.muted && <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">Muted</span>}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                    {entry.muted && (
                                        <button type="button" onClick={() => handleUnmute(targetId)} className="btn-secondary !text-[11px] !py-1 !px-2.5">
                                            Unmute
                                        </button>
                                    )}
                                    {isBlocked && (
                                        <button type="button" onClick={() => handleUnblock(targetId)} className="btn-secondary !text-[11px] !py-1 !px-2.5 text-rose-300">
                                            Unblock
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
