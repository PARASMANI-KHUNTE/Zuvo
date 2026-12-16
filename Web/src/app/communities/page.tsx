"use client";
import React, { useCallback, useEffect, useState } from "react";
import { Users, Plus, Loader2, ArrowRight, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function CommunitiesPage() {
    const router = useRouter();
    const { user } = useAuth();
    const { toast } = useToast();

    const [communities, setCommunities] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState("");
    const [createOpen, setCreateOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [form, setForm] = useState({ name: "", description: "", category: "tech", visibility: "public", flairsText: "Discussion, Question, Showcase" });

    const loadCommunities = useCallback(async (query = "") => {
        setLoading(true);
        try {
            const res = await apiClient.get(`/communities${query ? `?q=${encodeURIComponent(query)}` : ""}`);
            setCommunities(res.data?.data || []);
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to load communities", "error");
            setCommunities([]);
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        loadCommunities();
    }, [loadCommunities, user]);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim()) return;
        setCreating(true);
        try {
            const flairs = form.flairsText.split(",").map((s) => s.trim()).filter(Boolean);
            const res = await apiClient.post("/communities", {
                name: form.name,
                description: form.description,
                category: form.category,
                visibility: form.visibility,
                flairs,
                rules: [{ order: 1, title: "Be respectful", description: "Engage constructively with members." }],
            });
            if (res.data?.success) {
                toast("Community created!", "success");
                setCreateOpen(false);
                router.push(`/c/${res.data.data.slug}`);
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to create community", "error");
        } finally {
            setCreating(false);
        }
    };

    return (
        <ModuleGuard moduleId="communities">
            <div className="w-full max-w-4xl mx-auto space-y-6">
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                            <Users className="w-5 h-5" />
                        </div>
                        <div>
                            <h1 className="text-base font-semibold text-white">Communities</h1>
                            <p className="text-xs text-zinc-400">Topic spaces with rules, post flairs, moderator controls &amp; AI automod.</p>
                        </div>
                    </div>
                    {user && (
                        <button
                            type="button"
                            onClick={() => setCreateOpen((v) => !v)}
                            className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 flex items-center gap-1.5"
                        >
                            <Plus className="w-3.5 h-3.5" /> Create Community
                        </button>
                    )}
                </div>

                {createOpen && (
                    <form onSubmit={handleCreate} className="bg-[#111113]/90 border border-white/[0.12] rounded-xl p-5 space-y-3">
                        <h2 className="text-sm font-semibold text-white">Start a Community</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <input
                                required
                                placeholder="Community Name *"
                                value={form.name}
                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                placeholder="Category (e.g. tech, design)"
                                value={form.category}
                                onChange={(e) => setForm({ ...form, category: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <select
                                value={form.visibility}
                                onChange={(e) => setForm({ ...form, visibility: e.target.value })}
                                className="px-3 py-2 bg-zinc-900 border border-white/[0.1] rounded-lg text-xs text-white"
                            >
                                <option value="public">Public (Anyone joins)</option>
                                <option value="restricted">Restricted (Approval required)</option>
                                <option value="private">Private (Hidden &amp; invite/approval)</option>
                            </select>
                        </div>
                        <textarea
                            rows={2}
                            placeholder="Description & community charter..."
                            value={form.description}
                            onChange={(e) => setForm({ ...form, description: e.target.value })}
                            className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                        />
                        <input
                            placeholder="Flairs (comma separated)"
                            value={form.flairsText}
                            onChange={(e) => setForm({ ...form, flairsText: e.target.value })}
                            className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-1.5 text-xs text-zinc-400">Cancel</button>
                            <button type="submit" disabled={creating} className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold">
                                {creating ? "Creating..." : "Create"}
                            </button>
                        </div>
                    </form>
                )}

                <input
                    value={q}
                    onChange={(e) => {
                        setQ(e.target.value);
                        loadCommunities(e.target.value);
                    }}
                    placeholder="Search communities by name or topic..."
                    className="w-full px-3.5 py-2 bg-[#111113] border border-white/[0.08] rounded-xl text-xs text-white"
                />

                {loading ? (
                    <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>
                ) : communities.length === 0 ? (
                    <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-10 text-center text-xs text-zinc-500">
                        No communities yet. Create one to get started!
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {communities.map((c) => (
                            <button
                                key={c._id}
                                type="button"
                                onClick={() => router.push(`/c/${c.slug}`)}
                                className="text-left bg-[#111113]/80 border border-white/[0.08] hover:border-white/20 rounded-xl p-4 flex items-start justify-between gap-3 transition-all"
                            >
                                <div className="space-y-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-semibold text-white truncate">c/{c.slug}</span>
                                        {c.visibility !== "public" && <Lock className="w-3 h-3 text-amber-400" />}
                                        {c.viewerMembership?.status === "ACTIVE" && (
                                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                                                {c.viewerMembership.role}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-zinc-300 font-medium truncate">{c.name}</p>
                                    <p className="text-xs text-zinc-500 line-clamp-2">{c.description || "Community hub"}</p>
                                    <p className="text-[11px] text-zinc-500 pt-1">{c.membersCount || 1} members · {c.category}</p>
                                </div>
                                <ArrowRight className="w-4 h-4 text-zinc-500 flex-shrink-0 mt-1" />
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </ModuleGuard>
    );
}
