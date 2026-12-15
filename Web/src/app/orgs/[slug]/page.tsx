"use client";
import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Building2, Shield, Users, Briefcase, Loader2, UserPlus, Trash2, Check } from "lucide-react";
import apiClient, { setActiveOrgContext } from "@/lib/api";
import { useActingOrg } from "@/hooks/useActingOrg";
import { useToast } from "@/context/ToastContext";
import PostCard from "@/app/components/PostCard";
import { safeFormatDate } from "@/lib/date";
import ModuleGuard from "@/app/components/ModuleGuard";

const ORG_ROLES = ["ADMIN", "CONTENT_EDITOR", "MODERATOR", "RECRUITER", "MARKETPLACE_MANAGER", "ANALYST"];

export default function OrgDetailPage() {
    const { slug } = useParams();
    const router = useRouter();
    const { toast } = useToast();

    const [org, setOrg] = useState<any>(null);
    const [members, setMembers] = useState<any[]>([]);
    const [jobs, setJobs] = useState<any[]>([]);
    const [tab, setTab] = useState<"posts" | "team" | "jobs">("posts");
    const [loading, setLoading] = useState(true);

    const [inviteUsername, setInviteUsername] = useState("");
    const [inviteRole, setInviteRole] = useState("CONTENT_EDITOR");
    const [newJobTitle, setNewJobTitle] = useState("");
    const [newJobDesc, setNewJobDesc] = useState("");
    const [newJobType, setNewJobType] = useState("remote");

    const loadOrg = useCallback(async () => {
        if (!slug) return;
        setLoading(true);
        try {
            const res = await apiClient.get(`/orgs/${slug}`);
            const data = res.data?.data;
            setOrg(data);
            if (data?._id) {
                const jobRes = await apiClient.get(`/jobs?orgId=${data._id}`).catch(() => null);
                setJobs(jobRes?.data?.data || []);
                if (data.viewerRole) {
                    const memRes = await apiClient.get(`/orgs/${data._id}/members`, {
                        headers: { "X-Act-As-Org": data._id },
                    }).catch(() => null);
                    setMembers(memRes?.data?.data || []);
                }
            }
        } catch {
            setOrg(null);
        } finally {
            setLoading(false);
        }
    }, [slug]);

    useEffect(() => {
        loadOrg();
    }, [loadOrg]);

    const actingOrg = useActingOrg();
    const canManageRoles = ["OWNER", "ADMIN"].includes(org?.viewerRole);
    const canManageJobs = ["OWNER", "ADMIN", "RECRUITER"].includes(org?.viewerRole);
    const isActing = Boolean(org && actingOrg.orgId === org._id);

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!inviteUsername.trim() || !org) return;
        try {
            await apiClient.post(
                `/orgs/${org._id}/members`,
                { username: inviteUsername.trim().replace(/^@/, ""), role: inviteRole },
                { headers: { "X-Act-As-Org": org._id } }
            );
            toast("Team member added!", "success");
            setInviteUsername("");
            loadOrg();
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to add member", "error");
        }
    };

    const handleRoleChange = async (userId: string, role: string, status?: string) => {
        if (!org) return;
        try {
            await apiClient.patch(
                `/orgs/${org._id}/members/${userId}`,
                { role, ...(status ? { status } : {}) },
                { headers: { "X-Act-As-Org": org._id } }
            );
            toast("Member permissions updated", "success");
            loadOrg();
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not update member", "error");
        }
    };

    const handleRemoveMember = async (userId: string) => {
        if (!org) return;
        try {
            await apiClient.delete(`/orgs/${org._id}/members/${userId}`, {
                headers: { "X-Act-As-Org": org._id },
            });
            toast("Member removed", "info");
            loadOrg();
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not remove member", "error");
        }
    };

    const handleCreateJob = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!org || !newJobTitle.trim() || !newJobDesc.trim()) return;
        try {
            await apiClient.post(
                "/jobs",
                { title: newJobTitle.trim(), description: newJobDesc.trim(), workplaceType: newJobType },
                { headers: { "X-Act-As-Org": org._id } }
            );
            toast("Job posted!", "success");
            setNewJobTitle("");
            setNewJobDesc("");
            loadOrg();
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to post job", "error");
        }
    };

    if (loading) {
        return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>;
    }

    if (!org) {
        return <div className="text-center py-16 text-zinc-400 text-sm">Organization not found.</div>;
    }

    return (
        <ModuleGuard moduleId="business_tools">
            <div className="w-full max-w-4xl mx-auto space-y-6">
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                            <div className="w-14 h-14 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                                <Building2 className="w-7 h-7" />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h1 className="text-xl font-bold text-white">{org.name}</h1>
                                    {org.viewerRole && (
                                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                                            Role: {org.viewerRole}
                                        </span>
                                    )}
                                </div>
                                {org.tagline && <p className="text-xs text-zinc-300 mt-0.5">{org.tagline}</p>}
                                <p className="text-[11px] text-zinc-500 mt-1">
                                    {org.industry || "Organization"} · {org.location || "Global"} · {org.membersCount || 1} members
                                </p>
                            </div>
                        </div>

                        {org.viewerRole && (
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveOrgContext(
                                        isActing ? null : org._id,
                                        isActing ? null : org.name,
                                        isActing ? undefined : { slug: org.slug, role: org.viewerRole, logo: org.logo }
                                    );
                                    toast(isActing ? "Switched to Personal" : `Acting as ${org.name}`, "info");
                                }}
                                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
                                    isActing
                                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                        : "bg-white text-black border-white hover:bg-zinc-200"
                                }`}
                            >
                                {isActing && <Check className="w-3.5 h-3.5" />}
                                {isActing ? `Acting as ${org.name}` : "Act As Organization"}
                            </button>
                        )}
                    </div>

                    <div className="flex gap-2 border-t border-white/[0.06] pt-3">
                        {[
                            { id: "posts", label: `Posts (${org.posts?.length || 0})`, icon: Building2 },
                            { id: "jobs", label: `Jobs (${jobs.length})`, icon: Briefcase },
                            ...(org.viewerRole ? [{ id: "team", label: `Team & Roles (${members.length})`, icon: Users }] : []),
                        ].map((t) => {
                            const Icon = t.icon;
                            return (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setTab(t.id as any)}
                                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                                        tab === t.id ? "bg-white text-black" : "bg-white/[0.05] text-zinc-400 hover:text-white"
                                    }`}
                                >
                                    <Icon className="w-3.5 h-3.5" /> {t.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {tab === "posts" && (
                    <div className="space-y-4">
                        {(!org.posts || org.posts.length === 0) ? (
                            <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-8 text-center text-xs text-zinc-500">
                                No organization posts yet. Switch &ldquo;Act As {org.name}&rdquo; in the sidebar to publish as this organization.
                            </div>
                        ) : (
                            org.posts.map((post: any) => (
                                <PostCard
                                    key={post._id}
                                    id={post._id}
                                    postType={post.postType}
                                    author={org.name}
                                    avatar={post.author?.avatar}
                                    title={post.title}
                                    content={post.content}
                                    media={post.media}
                                    likes={post.likesCount || 0}
                                    comments={post.commentsCount || 0}
                                    reposts={post.repostsCount || 0}
                                    tags={post.tags}
                                    poll={post.poll}
                                    viewerPollVote={post.viewerPollVote}
                                    timestamp={safeFormatDate(post.createdAt, "MMM d")}
                                />
                            ))
                        )}
                    </div>
                )}

                {tab === "jobs" && (
                    <div className="space-y-4">
                        {canManageJobs && (
                            <form onSubmit={handleCreateJob} className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-3">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Post New Opening</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <input
                                        required
                                        placeholder="Job Title *"
                                        value={newJobTitle}
                                        onChange={(e) => setNewJobTitle(e.target.value)}
                                        className="sm:col-span-2 px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                                    />
                                    <select
                                        value={newJobType}
                                        onChange={(e) => setNewJobType(e.target.value)}
                                        className="px-3 py-2 bg-zinc-900 border border-white/[0.1] rounded-lg text-xs text-white"
                                    >
                                        <option value="remote">Remote</option>
                                        <option value="hybrid">Hybrid</option>
                                        <option value="onsite">On-site</option>
                                    </select>
                                </div>
                                <textarea
                                    required
                                    rows={3}
                                    placeholder="Role responsibilities, requirements & compensation..."
                                    value={newJobDesc}
                                    onChange={(e) => setNewJobDesc(e.target.value)}
                                    className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                                />
                                <div className="flex justify-end">
                                    <button type="submit" className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold">Publish Job</button>
                                </div>
                            </form>
                        )}
                        {jobs.length === 0 ? (
                            <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-8 text-center text-xs text-zinc-500">No active job postings.</div>
                        ) : (
                            jobs.map((job) => (
                                <div key={job._id} className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-4 flex items-center justify-between gap-3">
                                    <div>
                                        <p className="text-sm font-semibold text-white">{job.title}</p>
                                        <p className="text-xs text-zinc-400">{job.workplaceType} · {job.employmentType} · {job.applicationsCount || 0} applicants</p>
                                    </div>
                                    <button type="button" onClick={() => router.push("/jobs")} className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-semibold">
                                        View on Job Board
                                    </button>
                                </div>
                            ))
                        )}
                    </div>
                )}

                {tab === "team" && org.viewerRole && (
                    <div className="space-y-4">
                        {canManageRoles && (
                            <form onSubmit={handleInvite} className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-4 flex flex-wrap gap-2 items-center">
                                <UserPlus className="w-4 h-4 text-sky-400" />
                                <input
                                    required
                                    value={inviteUsername}
                                    onChange={(e) => setInviteUsername(e.target.value)}
                                    placeholder="@username to add"
                                    className="flex-1 min-w-[160px] px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                                />
                                <select
                                    value={inviteRole}
                                    onChange={(e) => setInviteRole(e.target.value)}
                                    className="px-3 py-2 bg-zinc-900 border border-white/[0.1] rounded-lg text-xs text-white"
                                >
                                    {ORG_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                                </select>
                                <button type="submit" className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold">Add Member</button>
                            </form>
                        )}
                        <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl divide-y divide-white/[0.06]">
                            {members.map((m) => (
                                <div key={m._id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-semibold text-white">
                                            {m.user?.name || "Member"} <span className="text-zinc-500">@{m.user?.username}</span>
                                        </p>
                                        <p className="text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5">
                                            <Shield className="w-3 h-3 text-sky-400" /> {m.role} · {m.status}
                                        </p>
                                    </div>
                                    {canManageRoles && m.role !== "OWNER" && (
                                        <div className="flex items-center gap-2">
                                            <select
                                                value={m.role}
                                                onChange={(e) => handleRoleChange(m.userId, e.target.value)}
                                                className="px-2.5 py-1.5 bg-zinc-900 border border-white/[0.1] rounded text-[11px] text-white"
                                            >
                                                {ORG_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                                            </select>
                                            <button
                                                type="button"
                                                onClick={() => handleRoleChange(m.userId, m.role, m.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}
                                                className="px-2.5 py-1.5 rounded bg-white/[0.06] text-[11px] text-amber-300"
                                            >
                                                {m.status === "ACTIVE" ? "Suspend" : "Activate"}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveMember(m.userId)}
                                                className="p-1.5 text-zinc-500 hover:text-rose-400"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </ModuleGuard>
    );
}
