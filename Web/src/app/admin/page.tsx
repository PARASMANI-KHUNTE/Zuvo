"use client";
import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
    Shield,
    Users,
    Flag,
    BarChart3,
    Sliders,
    AlertTriangle,
    CheckCircle2,
    XCircle,
    RotateCcw,
    Trash2,
    RefreshCw,
    Search,
    ArrowLeft,
} from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";

type AdminTab = "overview" | "moderation" | "users" | "analytics" | "feed" | "dlq";

const GATEWAY_ROOT = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1").replace(/\/api\/v1\/?$/, "");

export default function AdminDashboardPage() {
    const { user, loading: authLoading } = useAuth();
    const { toast } = useToast();
    const [tab, setTab] = useState<AdminTab>("overview");
    const [busy, setBusy] = useState(false);

    // Overview & Audit
    const [analytics, setAnalytics] = useState<any>(null);
    const [auditLogs, setAuditLogs] = useState<any[]>([]);

    // Moderation & Reports
    const [modQueue, setModQueue] = useState<any[]>([]);
    const [reports, setReports] = useState<any[]>([]);

    // Users
    const [users, setUsers] = useState<any[]>([]);
    const [userQuery, setUserQuery] = useState("");
    const [auditPage, setAuditPage] = useState(1);
    const [auditPages, setAuditPages] = useState(1);
    const [modPage, setModPage] = useState(1);
    const [modPages, setModPages] = useState(1);
    const [repPage, setRepPage] = useState(1);
    const [repPages, setRepPages] = useState(1);
    const [userPage, setUserPage] = useState(1);
    const [userPages, setUserPages] = useState(1);

    // Feed Config
    const [weights, setWeights] = useState({ interest: 2.5, affinity: 2.0, dwell: 1.5, engagement: 1.2, freshness: 3.0 });
    const [pinnedInput, setPinnedInput] = useState("");
    const [suppressedInput, setSuppressedInput] = useState("");

    // DLQ
    const [dlqEntries, setDlqEntries] = useState<any[]>([]);

    const loadTabData = useCallback(async (activeTab: AdminTab) => {
        setBusy(true);
        try {
            if (activeTab === "overview" || activeTab === "analytics") {
                const [anaRes, auditRes] = await Promise.all([
                    apiClient.get("/admin/analytics", { baseURL: GATEWAY_ROOT }),
                    apiClient.get(`/admin/audit-logs?page=${auditPage}&limit=20`, { baseURL: GATEWAY_ROOT }),
                ]);
                setAnalytics(anaRes.data?.data || null);
                setAuditLogs(auditRes.data?.data || []);
                setAuditPages(Number(auditRes.data?.pages || 1));
            } else if (activeTab === "moderation") {
                const [modRes, repRes] = await Promise.all([
                    apiClient.get(`/blogs/moderation/queue?page=${modPage}&limit=20`),
                    apiClient.get(`/interactions/admin/reports?page=${repPage}&limit=20`),
                ]);
                setModQueue(modRes.data?.data || []);
                setModPages(Number(modRes.data?.pages || 1));
                setReports(repRes.data?.data || []);
                setRepPages(Number(repRes.data?.pages || 1));
            } else if (activeTab === "users") {
                const res = await apiClient.get(`/auth/admin/users?q=${encodeURIComponent(userQuery)}&page=${userPage}&limit=20`);
                setUsers(res.data?.data || []);
                setUserPages(Number(res.data?.pages || 1));
            } else if (activeTab === "feed") {
                const res = await apiClient.get("/feed/admin/config");
                const cfg = res.data?.data;
                if (cfg) {
                    setWeights((prev) => cfg.weights || prev);
                    setPinnedInput((cfg.pinnedPostIds || []).join(", "));
                    setSuppressedInput((cfg.suppressedTags || []).join(", "));
                }
            } else if (activeTab === "dlq") {
                const res = await apiClient.get("/admin/dlq?limit=50", { baseURL: GATEWAY_ROOT });
                setDlqEntries(res.data?.data || []);
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to load admin data", "error");
        } finally {
            setBusy(false);
        }
    }, [userQuery, toast, auditPage, modPage, repPage, userPage]);

    useEffect(() => {
        if (!authLoading && user?.role === "admin") {
            loadTabData(tab);
        }
    }, [authLoading, user, tab, loadTabData]);

    if (authLoading) {
        return <div className="min-h-screen pt-24 text-center text-zinc-400">Checking permissions...</div>;
    }

    if (!user || user.role !== "admin") {
        return (
            <div className="min-h-screen pt-28 px-4 flex flex-col items-center text-center">
                <Shield className="w-12 h-12 text-zinc-500 mb-3" />
                <h1 className="text-xl font-semibold text-white">Admin Access Required</h1>
                <p className="text-sm text-zinc-400 mt-1 mb-5">You do not have permission to view the admin console.</p>
                <Link href="/" className="btn-primary text-xs px-4 py-2 flex items-center gap-2">
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to Feed
                </Link>
            </div>
        );
    }

    const handleModeratePost = async (id: string, decision: "approved" | "flagged_hidden") => {
        try {
            await apiClient.patch(`/blogs/moderation/${id}`, { decision });
            setModQueue(prev => prev.filter(p => p._id !== id));
            toast(`Post ${decision === "approved" ? "approved" : "hidden"}`, "success");
        } catch {
            toast("Moderation update failed", "error");
        }
    };

    const handleReviewReport = async (id: string, status: "reviewed" | "dismissed" | "action_taken") => {
        try {
            await apiClient.patch(`/interactions/admin/reports/${id}`, { status });
            setReports(prev => prev.map(r => r._id === id ? { ...r, status } : r));
            toast(`Report marked ${status}`, "success");
        } catch {
            toast("Failed to update report", "error");
        }
    };

    const handleUserStatus = async (id: string, accountStatus: "active" | "deactivated") => {
        try {
            await apiClient.patch(`/auth/admin/users/${id}/status`, { accountStatus });
            setUsers(prev => prev.map(u => u._id === id ? { ...u, accountStatus } : u));
            toast(`User ${accountStatus === "deactivated" ? "suspended" : "reactivated"}`, "success");
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to update user status", "error");
        }
    };

    const handleUserRole = async (id: string, role: "user" | "admin") => {
        try {
            await apiClient.patch(`/auth/admin/users/${id}/role`, { role });
            setUsers(prev => prev.map(u => u._id === id ? { ...u, role } : u));
            toast(`Role updated to ${role}`, "success");
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to update role", "error");
        }
    };

    const handleSaveFeedConfig = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const pinnedPostIds = pinnedInput.split(",").map(s => s.trim()).filter(Boolean);
            const suppressedTags = suppressedInput.split(",").map(s => s.trim()).filter(Boolean);
            await apiClient.put("/feed/admin/config", { weights, pinnedPostIds, suppressedTags });
            toast("Feed configuration saved", "success");
        } catch {
            toast("Failed to save feed config", "error");
        }
    };

    const handleReplayDlq = async (entryId: string) => {
        try {
            await apiClient.post("/admin/dlq/replay", { entryId }, { baseURL: GATEWAY_ROOT });
            setDlqEntries(prev => prev.filter(e => e.id !== entryId));
            toast("Task replayed to worker queue", "success");
        } catch {
            toast("Replay failed", "error");
        }
    };

    const handlePurgeDlq = async () => {
        try {
            await apiClient.delete("/admin/dlq/purge", { baseURL: GATEWAY_ROOT });
            setDlqEntries([]);
            toast("Dead-letter queue purged", "success");
        } catch {
            toast("Purge failed", "error");
        }
    };

    const tabs: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
        { id: "overview", label: "Overview", icon: <Shield className="w-3.5 h-3.5" /> },
        { id: "moderation", label: "Moderation & Reports", icon: <Flag className="w-3.5 h-3.5" /> },
        { id: "users", label: "Users", icon: <Users className="w-3.5 h-3.5" /> },
        { id: "analytics", label: "Analytics", icon: <BarChart3 className="w-3.5 h-3.5" /> },
        { id: "feed", label: "Feed Controls", icon: <Sliders className="w-3.5 h-3.5" /> },
        { id: "dlq", label: "DLQ Inspector", icon: <AlertTriangle className="w-3.5 h-3.5" /> },
    ];

    return (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 pb-16">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                        <Shield className="w-6 h-6 text-emerald-400" /> Admin Control Center
                    </h1>
                    <p className="text-xs text-zinc-400 mt-1">Manage moderation, users, feed ranking, analytics, and worker queues.</p>
                </div>
                <button
                    onClick={() => loadTabData(tab)}
                    disabled={busy}
                    className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"
                >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} /> Refresh
                </button>
            </div>

            <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3 mb-6">
                {tabs.map(t => (
                    <button
                        key={t.id}
                        onClick={() => setTab(t.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            tab === t.id
                                ? "bg-white text-zinc-950"
                                : "bg-zinc-900/60 text-zinc-400 hover:text-white border border-white/[0.06]"
                        }`}
                    >
                        {t.icon} {t.label}
                    </button>
                ))}
            </div>

            {tab === "overview" && (
                <div className="space-y-6">
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                        <StatCard label="Total Users" value={analytics?.users?.total ?? "-"} />
                        <StatCard label="Active Users" value={analytics?.users?.active ?? "-"} />
                        <StatCard label="Suspended" value={analytics?.users?.suspended ?? "-"} />
                        <StatCard label="Total Posts" value={analytics?.posts?.total ?? "-"} />
                        <StatCard label="Flagged Posts" value={analytics?.posts?.flagged ?? "-"} />
                        <StatCard label="Pending Reports" value={analytics?.reports?.pending ?? "-"} />
                    </div>

                    <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-4">
                        <h2 className="text-sm font-semibold text-white mb-3">Recent Audit Logs</h2>
                        <div className="space-y-2 max-h-96 overflow-y-auto">
                            {auditLogs.length === 0 ? (
                                <p className="text-xs text-zinc-500">No audit entries yet.</p>
                            ) : (
                                auditLogs.map((log, i) => (
                                    <div key={log._id || i} className="flex items-center justify-between text-xs border-b border-white/[0.05] pb-2">
                                        <div>
                                            <span className="font-mono text-emerald-400">{log.action}</span>
                                            <span className="text-zinc-400 ml-2">{log.resource}</span>
                                        </div>
                                        <span className="text-zinc-500">{new Date(log.createdAt).toLocaleString()}</span>
                                    </div>
                                ))
                            )}
                        </div>
                        {auditPages > 1 && (
                            <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/[0.06] text-xs">
                                <button
                                    type="button"
                                    disabled={auditPage <= 1 || busy}
                                    onClick={() => setAuditPage(p => Math.max(1, p - 1))}
                                    className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40"
                                >
                                    Previous
                                </button>
                                <span className="text-zinc-400">Page {auditPage} of {auditPages}</span>
                                <button
                                    type="button"
                                    disabled={auditPage >= auditPages || busy}
                                    onClick={() => setAuditPage(p => p + 1)}
                                    className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40"
                                >
                                    Next
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {tab === "moderation" && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-4">
                        <h2 className="text-sm font-semibold text-white mb-3">Post Moderation Queue ({modQueue.length})</h2>
                        <div className="space-y-3">
                            {modQueue.length === 0 && <p className="text-xs text-zinc-500">No flagged posts in queue.</p>}
                            {modQueue.map(post => (
                                <div key={post._id} className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] flex flex-col gap-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-sm font-medium text-white truncate">{post.title || post.slug}</span>
                                        <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                                            {post.moderationStatus} ({Number(post.moderationScore || 0).toFixed(2)})
                                        </span>
                                    </div>
                                    <div className="flex gap-2">
                                        <button onClick={() => handleModeratePost(post._id, "approved")} className="text-xs px-2.5 py-1 rounded bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 flex items-center gap-1">
                                            <CheckCircle2 className="w-3 h-3" /> Approve
                                        </button>
                                        <button onClick={() => handleModeratePost(post._id, "flagged_hidden")} className="text-xs px-2.5 py-1 rounded bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 flex items-center gap-1">
                                            <XCircle className="w-3 h-3" /> Hide
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                        {modPages > 1 && (
                            <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/[0.06] text-xs">
                                <button type="button" disabled={modPage <= 1 || busy} onClick={() => setModPage(p => Math.max(1, p - 1))} className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40">Previous</button>
                                <span className="text-zinc-400">Page {modPage} of {modPages}</span>
                                <button type="button" disabled={modPage >= modPages || busy} onClick={() => setModPage(p => p + 1)} className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40">Next</button>
                            </div>
                        )}
                    </div>

                    <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-4">
                        <h2 className="text-sm font-semibold text-white mb-3">User Safety Reports ({reports.length})</h2>
                        <div className="space-y-3">
                            {reports.length === 0 && <p className="text-xs text-zinc-500">No reports found.</p>}
                            {reports.map(r => (
                                <div key={r._id} className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] flex flex-col gap-2">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-medium text-white">{r.targetType.toUpperCase()} · {r.reason}</span>
                                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">{r.status}</span>
                                    </div>
                                    {r.details && <p className="text-xs text-zinc-400">{r.details}</p>}
                                    <div className="flex gap-2">
                                        <button onClick={() => handleReviewReport(r._id, "action_taken")} className="text-xs px-2.5 py-1 rounded bg-rose-600/20 text-rose-300">Action Taken</button>
                                        <button onClick={() => handleReviewReport(r._id, "reviewed")} className="text-xs px-2.5 py-1 rounded bg-emerald-600/20 text-emerald-300">Reviewed</button>
                                        <button onClick={() => handleReviewReport(r._id, "dismissed")} className="text-xs px-2.5 py-1 rounded bg-zinc-800 text-zinc-300">Dismiss</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                        {repPages > 1 && (
                            <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/[0.06] text-xs">
                                <button type="button" disabled={repPage <= 1 || busy} onClick={() => setRepPage(p => Math.max(1, p - 1))} className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40">Previous</button>
                                <span className="text-zinc-400">Page {repPage} of {repPages}</span>
                                <button type="button" disabled={repPage >= repPages || busy} onClick={() => setRepPage(p => p + 1)} className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40">Next</button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {tab === "users" && (
                <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-4 space-y-4">
                    <div className="flex gap-2">
                        <div className="flex-1 flex items-center gap-2 bg-zinc-950 border border-white/[0.08] rounded-lg px-3 py-1.5">
                            <Search className="w-3.5 h-3.5 text-zinc-500" />
                            <input
                                value={userQuery}
                                onChange={(e) => setUserQuery(e.target.value)}
                                placeholder="Search by name, username, or email..."
                                className="bg-transparent text-xs text-white outline-none w-full"
                            />
                        </div>
                        <button onClick={() => { setUserPage(1); loadTabData("users"); }} className="btn-primary text-xs px-4 py-1.5">Search</button>
                    </div>
                    <div className="space-y-2">
                        {users.map(u => (
                            <div key={u._id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] text-xs">
                                <div>
                                    <div className="text-white font-medium">{u.name} <span className="text-zinc-400">@{u.username}</span></div>
                                    <div className="text-zinc-500">{u.email} · role: <span className="text-zinc-300">{u.role}</span> · status: <span className="text-zinc-300">{u.accountStatus}</span></div>
                                </div>
                                <div className="flex gap-2">
                                    {u.accountStatus === "active" ? (
                                        <button onClick={() => handleUserStatus(u._id, "deactivated")} className="px-2.5 py-1 rounded bg-rose-600/20 text-rose-300">Suspend</button>
                                    ) : (
                                        <button onClick={() => handleUserStatus(u._id, "active")} className="px-2.5 py-1 rounded bg-emerald-600/20 text-emerald-300">Reactivate</button>
                                    )}
                                    <button
                                        onClick={() => handleUserRole(u._id, u.role === "admin" ? "user" : "admin")}
                                        className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200"
                                    >
                                        {u.role === "admin" ? "Demote to User" : "Promote to Admin"}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                    {userPages > 1 && (
                        <div className="flex items-center justify-between pt-3 border-t border-white/[0.06] text-xs">
                            <button type="button" disabled={userPage <= 1 || busy} onClick={() => setUserPage(p => Math.max(1, p - 1))} className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40">Previous</button>
                            <span className="text-zinc-400">Page {userPage} of {userPages}</span>
                            <button type="button" disabled={userPage >= userPages || busy} onClick={() => setUserPage(p => p + 1)} className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 disabled:opacity-40">Next</button>
                        </div>
                    )}
                </div>
            )}

            {tab === "analytics" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-4">
                        <h2 className="text-sm font-semibold text-white mb-3">Trending User Interests</h2>
                        <div className="space-y-2">
                            {(analytics?.trendingInterests || []).map((item: any) => (
                                <div key={item.tag} className="flex items-center justify-between text-xs border-b border-white/[0.05] pb-1.5">
                                    <span className="text-zinc-200">#{item.tag}</span>
                                    <span className="font-mono text-emerald-400">{item.score}</span>
                                </div>
                            ))}
                            {(!analytics?.trendingInterests || analytics.trendingInterests.length === 0) && (
                                <p className="text-xs text-zinc-500">No interest signals recorded yet.</p>
                            )}
                        </div>
                    </div>

                    <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-4">
                        <h2 className="text-sm font-semibold text-white mb-3">Top Dwell Time Posts</h2>
                        <div className="space-y-2">
                            {(analytics?.topDwellPosts || []).map((item: any) => (
                                <div key={item.postId} className="flex items-center justify-between text-xs border-b border-white/[0.05] pb-1.5">
                                    <span className="font-mono text-zinc-300">{item.postId}</span>
                                    <span className="text-zinc-400">{Math.round((item.dwellMs || 0) / 1000)}s dwell</span>
                                </div>
                            ))}
                            {(!analytics?.topDwellPosts || analytics.topDwellPosts.length === 0) && (
                                <p className="text-xs text-zinc-500">No dwell metrics recorded yet.</p>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {tab === "feed" && (
                <form onSubmit={handleSaveFeedConfig} className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-5 space-y-4 max-w-2xl">
                    <h2 className="text-sm font-semibold text-white">For You Ranking Weights & Overrides</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {(Object.keys(weights) as (keyof typeof weights)[]).map(key => (
                            <label key={key} className="flex flex-col gap-1 text-xs text-zinc-300">
                                <span className="capitalize">{key} Weight ({weights[key]})</span>
                                <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    max="10"
                                    value={weights[key]}
                                    onChange={(e) => setWeights(prev => ({ ...prev, [key]: Number(e.target.value) }))}
                                    className="bg-zinc-950 border border-white/[0.08] rounded-lg px-3 py-1.5 text-white"
                                />
                            </label>
                        ))}
                    </div>
                    <label className="flex flex-col gap-1 text-xs text-zinc-300">
                        <span>Pinned Post IDs (comma-separated)</span>
                        <input
                            value={pinnedInput}
                            onChange={(e) => setPinnedInput(e.target.value)}
                            placeholder="66f..., 66a..."
                            className="bg-zinc-950 border border-white/[0.08] rounded-lg px-3 py-2 text-white"
                        />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-zinc-300">
                        <span>Suppressed Tags (comma-separated)</span>
                        <input
                            value={suppressedInput}
                            onChange={(e) => setSuppressedInput(e.target.value)}
                            placeholder="spam, giveaway"
                            className="bg-zinc-950 border border-white/[0.08] rounded-lg px-3 py-2 text-white"
                        />
                    </label>
                    <button type="submit" className="btn-primary text-xs px-4 py-2">Save Feed Configuration</button>
                </form>
            )}

            {tab === "dlq" && (
                <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-4 space-y-4">
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-white">Dead-Letter Queue ({dlqEntries.length})</h2>
                        {dlqEntries.length > 0 && (
                            <button onClick={handlePurgeDlq} className="text-xs px-3 py-1.5 rounded bg-rose-600/20 text-rose-300 flex items-center gap-1.5">
                                <Trash2 className="w-3.5 h-3.5" /> Purge All
                            </button>
                        )}
                    </div>
                    <div className="space-y-2">
                        {dlqEntries.length === 0 && <p className="text-xs text-zinc-500">Dead-letter queue is empty.</p>}
                        {dlqEntries.map(entry => (
                            <div key={entry.id} className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] flex items-center justify-between gap-3 text-xs">
                                <div className="min-w-0">
                                    <div className="font-mono text-white">{entry.id} · {entry.task?.type || "UNKNOWN"}</div>
                                    <div className="text-rose-400 truncate">{entry.error}</div>
                                </div>
                                <button onClick={() => handleReplayDlq(entry.id)} className="px-3 py-1.5 rounded bg-emerald-600/20 text-emerald-300 flex items-center gap-1 flex-shrink-0">
                                    <RotateCcw className="w-3 h-3" /> Replay
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

function StatCard({ label, value }: { label: string; value: number | string }) {
    return (
        <div className="bg-zinc-900/50 border border-white/[0.08] rounded-xl p-3.5">
            <div className="text-[11px] text-zinc-400">{label}</div>
            <div className="text-xl font-bold text-white mt-1">{value}</div>
        </div>
    );
}
