"use client";
import React, { useCallback, useEffect, useState } from "react";
import { Video, Plus, Eye, Heart, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useActingOrg } from "@/hooks/useActingOrg";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function LiveStreamsDirectoryPage() {
    const router = useRouter();
    const { user } = useAuth();
    const { toast } = useToast();
    const actingOrg = useActingOrg();

    const [streams, setStreams] = useState<any[]>([]);
    const [tab, setTab] = useState<"live" | "ended">("live");
    const [loading, setLoading] = useState(true);
    const [goLiveOpen, setGoLiveOpen] = useState(false);
    const [title, setTitle] = useState("");
    const [category, setCategory] = useState("coding");
    const [slowModeSec, setSlowModeSec] = useState(0);
    const [starting, setStarting] = useState(false);

    const loadStreams = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiClient.get(`/streams?status=${tab}`);
            setStreams(res.data?.data || []);
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to load live streams", "error");
            setStreams([]);
        } finally {
            setLoading(false);
        }
    }, [tab, toast]);

    useEffect(() => {
        loadStreams();
    }, [loadStreams]);

    const handleGoLive = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) return;
        setStarting(true);
        try {
            const res = await apiClient.post("/streams", {
                title: title.trim(),
                category,
                slowModeSec,
                ...(actingOrg.orgId ? { organizationId: actingOrg.orgId } : {}),
            });
            const streamId = res.data?.data?.stream?._id;
            if (streamId) {
                toast("Stream broadcast studio live!", "success");
                router.push(`/live/${streamId}`);
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to start live stream", "error");
        } finally {
            setStarting(false);
        }
    };

    return (
        <ModuleGuard moduleId="live">
            <div className="w-full max-w-5xl mx-auto space-y-6">
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
                            <Video className="w-5 h-5" />
                        </div>
                        <div>
                            <h1 className="text-base font-semibold text-white">Zuvo Live</h1>
                            <p className="text-xs text-zinc-400">Interactive video streams with co-hosts, HLS scaling, real-time chat &amp; VOD archival.</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setTab("live")}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === "live" ? "bg-white text-black" : "bg-white/[0.05] text-zinc-400"}`}
                        >
                            Live Now
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab("ended")}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === "ended" ? "bg-white text-black" : "bg-white/[0.05] text-zinc-400"}`}
                        >
                            VOD Replays
                        </button>
                        {user && (
                            <button
                                type="button"
                                onClick={() => setGoLiveOpen((v) => !v)}
                                className="px-4 py-2 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600 flex items-center gap-1.5"
                            >
                                <Plus className="w-3.5 h-3.5" /> Go Live
                            </button>
                        )}
                    </div>
                </div>

                {goLiveOpen && (
                    <form onSubmit={handleGoLive} className="bg-[#111113]/90 border border-rose-500/30 rounded-xl p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <h2 className="text-sm font-semibold text-white">Configure Broadcast</h2>
                            {actingOrg.orgId && (
                                <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-300 text-[11px] font-semibold">
                                    Broadcasting as {actingOrg.orgName}
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <input
                                required
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Stream Title *"
                                className="sm:col-span-2 px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                                placeholder="Category (e.g. coding)"
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs text-zinc-400">
                                <span>Chat slow-mode (sec):</span>
                                <input
                                    type="number"
                                    min={0}
                                    max={60}
                                    value={slowModeSec}
                                    onChange={(e) => setSlowModeSec(Number(e.target.value) || 0)}
                                    className="w-16 px-2 py-1 bg-white/[0.04] border border-white/[0.1] rounded text-white"
                                />
                            </div>
                            <button type="submit" disabled={starting} className="px-4 py-2 rounded-lg bg-rose-500 text-white text-xs font-semibold">
                                {starting ? "Starting..." : "Start Broadcast"}
                            </button>
                        </div>
                    </form>
                )}

                {loading ? (
                    <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>
                ) : streams.length === 0 ? (
                    <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-10 text-center text-xs text-zinc-500">
                        No {tab === "live" ? "active streams" : "VOD replays"} available yet.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {streams.map((st) => (
                            <button
                                key={st._id}
                                type="button"
                                onClick={() => router.push(`/live/${st._id}`)}
                                className="text-left bg-[#111113]/80 border border-white/[0.08] hover:border-rose-500/40 rounded-xl p-4 space-y-2.5 transition-all"
                            >
                                <div className="h-32 rounded-lg bg-gradient-to-br from-rose-950/60 to-zinc-900 p-3 flex flex-col justify-between">
                                    <div className="flex items-center justify-between">
                                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${st.status === "live" ? "bg-rose-500 text-white" : "bg-zinc-700 text-zinc-200"}`}>
                                            {st.status === "live" ? "LIVE" : "VOD"}
                                        </span>
                                        <span className="text-[11px] text-zinc-200 flex items-center gap-1">
                                            <Eye className="w-3 h-3" /> {st.viewerCount || 0}
                                        </span>
                                    </div>
                                    <span className="text-[11px] text-zinc-300 flex items-center gap-1 self-end">
                                        <Heart className="w-3 h-3 text-rose-400" /> {st.heartsCount || 0}
                                    </span>
                                </div>
                                <h3 className="text-sm font-semibold text-white line-clamp-1">{st.title}</h3>
                                <p className="text-xs text-zinc-400">@{st.host?.username || "creator"} · {st.category}</p>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </ModuleGuard>
    );
}
