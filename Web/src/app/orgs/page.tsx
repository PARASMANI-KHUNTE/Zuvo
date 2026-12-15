"use client";
import React, { useCallback, useEffect, useState } from "react";
import { Building2, Plus, Loader2, Shield, ArrowRight, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import apiClient, { setActiveOrgContext } from "@/lib/api";
import { useActingOrg } from "@/hooks/useActingOrg";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function OrgsPage() {
    const router = useRouter();
    const { user } = useAuth();
    const { toast } = useToast();

    const [orgs, setOrgs] = useState<any[]>([]);
    const [myOrgs, setMyOrgs] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const actingOrg = useActingOrg();
    const actingOrgId = actingOrg.orgId;
    const [createOpen, setCreateOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [form, setForm] = useState({ name: "", tagline: "", industry: "", location: "", size: "11-50", website: "" });

    const loadData = useCallback(async (q = "") => {
        setLoading(true);
        try {
            const [allRes, mineRes] = await Promise.allSettled([
                apiClient.get(`/orgs${q ? `?q=${encodeURIComponent(q)}` : ""}`),
                user ? apiClient.get("/orgs/mine") : Promise.resolve({ data: { data: [] } }),
            ]);
            if (allRes.status === "fulfilled") setOrgs(allRes.value.data?.data || []);
            if (mineRes.status === "fulfilled") setMyOrgs(mineRes.value.data?.data || []);
        } finally {
            setLoading(false);
        }
    }, [user]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleCreateOrg = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim()) return;
        setCreating(true);
        try {
            const res = await apiClient.post("/orgs", form);
            if (res.data?.success) {
                toast("Organization created!", "success");
                setCreateOpen(false);
                setForm({ name: "", tagline: "", industry: "", location: "", size: "11-50", website: "" });
                router.push(`/orgs/${res.data.data.slug}`);
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to create organization", "error");
        } finally {
            setCreating(false);
        }
    };

    const toggleActAs = (org: any) => {
        const nextId = actingOrgId === org._id ? null : org._id;
        setActiveOrgContext(
            nextId,
            nextId ? org.name : null,
            nextId ? { slug: org.slug, role: org.viewerRole, logo: org.logo } : undefined
        );
        toast(nextId ? `Acting as ${org.name}` : "Switched back to Personal profile", "info");
    };

    return (
        <ModuleGuard moduleId="business_tools">
            <div className="w-full max-w-4xl mx-auto space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-400">
                            <Building2 className="w-5 h-5" />
                        </div>
                        <div>
                            <h1 className="text-base font-semibold text-white">Organizations &amp; Team Pages</h1>
                            <p className="text-xs text-zinc-400">Switch context, assign team RBAC roles, publish brand updates, and hire talent.</p>
                        </div>
                    </div>
                    {user && (
                        <button
                            type="button"
                            onClick={() => setCreateOpen((v) => !v)}
                            className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 flex items-center gap-1.5"
                        >
                            <Plus className="w-3.5 h-3.5" /> Create Organization
                        </button>
                    )}
                </div>

                {createOpen && (
                    <form onSubmit={handleCreateOrg} className="bg-[#111113]/90 border border-white/[0.12] rounded-xl p-5 space-y-3">
                        <h2 className="text-sm font-semibold text-white">New Organization Page</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                                required
                                placeholder="Organization Name *"
                                value={form.name}
                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                placeholder="Tagline (e.g. Cloud Infrastructure for Builders)"
                                value={form.tagline}
                                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                placeholder="Industry (e.g. Developer Tools)"
                                value={form.industry}
                                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                placeholder="Location (e.g. San Francisco / Remote)"
                                value={form.location}
                                onChange={(e) => setForm({ ...form, location: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-1.5 text-xs text-zinc-400">Cancel</button>
                            <button type="submit" disabled={creating} className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold">
                                {creating ? "Creating..." : "Create Page"}
                            </button>
                        </div>
                    </form>
                )}

                {myOrgs.length > 0 && (
                    <div className="space-y-3">
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Your Organizations</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {myOrgs.map((org) => {
                                const isActing = actingOrgId === org._id;
                                return (
                                    <div key={org._id} className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-4 flex items-center justify-between gap-3">
                                        <div className="min-w-0 cursor-pointer" onClick={() => router.push(`/orgs/${org.slug}`)}>
                                            <div className="flex items-center gap-2">
                                                <p className="text-sm font-semibold text-white truncate">{org.name}</p>
                                                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-semibold flex items-center gap-1">
                                                    <Shield className="w-2.5 h-2.5" /> {org.viewerRole}
                                                </span>
                                            </div>
                                            <p className="text-xs text-zinc-400 truncate mt-0.5">{org.tagline || org.industry || "Organization"}</p>
                                        </div>
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => toggleActAs(org)}
                                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 border ${
                                                    isActing
                                                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                                        : "bg-white/[0.05] text-zinc-300 border-white/[0.1] hover:bg-white/[0.1]"
                                                }`}
                                            >
                                                {isActing && <Check className="w-3 h-3" />}
                                                {isActing ? "Acting" : "Act As"}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => router.push(`/orgs/${org.slug}`)}
                                                className="p-1.5 rounded-lg bg-white/[0.05] text-zinc-300 hover:text-white"
                                            >
                                                <ArrowRight className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Browse Organizations</h2>
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                loadData(e.target.value);
                            }}
                            placeholder="Search organizations..."
                            className="px-3 py-1.5 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white w-56"
                        />
                    </div>
                    {loading ? (
                        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>
                    ) : orgs.length === 0 ? (
                        <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-8 text-center text-xs text-zinc-500">
                            No organizations found. Create the first one above!
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {orgs.map((org) => (
                                <button
                                    key={org._id}
                                    type="button"
                                    onClick={() => router.push(`/orgs/${org.slug}`)}
                                    className="text-left bg-[#111113]/80 border border-white/[0.08] hover:border-white/20 rounded-xl p-4 space-y-1 transition-all"
                                >
                                    <p className="text-sm font-semibold text-white">{org.name}</p>
                                    <p className="text-xs text-zinc-400 line-clamp-2">{org.tagline || org.description || "Organization Page"}</p>
                                    <p className="text-[11px] text-zinc-500 pt-1">{org.industry || "General"} · {org.membersCount || 1} members</p>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </ModuleGuard>
    );
}
