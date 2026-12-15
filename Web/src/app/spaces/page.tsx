"use client";
import React, { useCallback, useEffect, useState } from "react";
import { Radio, Plus, Users, Loader2, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function SpacesPage() {
    const router = useRouter();
    const { user } = useAuth();
    const { toast } = useToast();

    const [spaces, setSpaces] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [createOpen, setCreateOpen] = useState(false);
    const [title, setTitle] = useState("");
    const [category, setCategory] = useState("tech");
    const [creating, setCreating] = useState(false);

    const loadSpaces = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiClient.get("/spaces");
            setSpaces(res.data?.data || []);
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to load audio spaces", "error");
            setSpaces([]);
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        loadSpaces();
    }, [loadSpaces]);

    const handleStartSpace = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) return;
        setCreating(true);
        try {
            const res = await apiClient.post("/spaces", { title: title.trim(), category });
            const spaceId = res.data?.data?.space?._id;
            if (spaceId) {
                toast("Audio Space started!", "success");
                router.push(`/spaces/${spaceId}`);
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not start Space", "error");
        } finally {
            setCreating(false);
        }
    };

    return (
        <ModuleGuard moduleId="calls">
            <div className="w-full max-w-4xl mx-auto space-y-6">
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-300">
                            <Radio className="w-5 h-5" />
                        </div>
                        <div>
                            <h1 className="text-base font-semibold text-white">Live Audio Spaces</h1>
                            <p className="text-xs text-zinc-400">Host live audio panels, raise your hand to speak, and tune in with low-latency WebRTC.</p>
                        </div>
                    </div>
                    {user && (
                        <button
                            type="button"
                            onClick={() => setCreateOpen((v) => !v)}
                            className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 flex items-center gap-1.5"
                        >
                            <Plus className="w-3.5 h-3.5" /> Start a Space
                        </button>
                    )}
                </div>

                {createOpen && (
                    <form onSubmit={handleStartSpace} className="bg-[#111113]/90 border border-white/[0.12] rounded-xl p-5 space-y-3">
                        <h2 className="text-sm font-semibold text-white">Launch Audio Space</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <input
                                required
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Topic (e.g. Scaling Distributed APIs)"
                                className="sm:col-span-2 px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                                placeholder="Category"
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-1.5 text-xs text-zinc-400">Cancel</button>
                            <button type="submit" disabled={creating} className="px-4 py-2 rounded-lg bg-violet-500 text-white text-xs font-semibold">
                                {creating ? "Starting..." : "Go Live Audio"}
                            </button>
                        </div>
                    </form>
                )}

                {loading ? (
                    <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>
                ) : spaces.length === 0 ? (
                    <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-10 text-center text-xs text-zinc-500">
                        No live Audio Spaces right now. Start one above!
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {spaces.map((sp) => (
                            <button
                                key={sp._id}
                                type="button"
                                onClick={() => router.push(`/spaces/${sp._id}`)}
                                className="text-left bg-gradient-to-br from-violet-950/50 to-[#111113] border border-violet-500/25 hover:border-violet-400/60 rounded-xl p-5 space-y-3 transition-all"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold uppercase">
                                        LIVE · {sp.category}
                                    </span>
                                    <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                                        <Users className="w-3 h-3" /> {sp.viewerCount || 1} listening
                                    </span>
                                </div>
                                <h3 className="text-sm font-bold text-white">{sp.title}</h3>
                                <div className="flex items-center justify-between pt-1 text-xs text-zinc-400">
                                    <span>Hosted by {sp.host?.name || "Host"}</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </ModuleGuard>
    );
}
