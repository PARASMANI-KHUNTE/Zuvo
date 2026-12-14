"use client";
import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shield, Users, Pin, Lock, Trash2, Check, Loader2, AlertTriangle, Settings } from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import CreatePost from "@/app/components/CreatePost";
import PostCard from "@/app/components/PostCard";
import { safeFormatDate } from "@/lib/date";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function CommunityDetailPage() {
    const { slug } = useParams();
    const { user } = useAuth();
    const { toast } = useToast();

    const [community, setCommunity] = useState<any>(null);
    const [posts, setPosts] = useState<any[]>([]);
    const [selectedFlair, setSelectedFlair] = useState("");
    const [modQueue, setModQueue] = useState<any>({ posts: [], pendingMembers: [] });
    const [showModTools, setShowModTools] = useState(false);
    const [loading, setLoading] = useState(true);
    const [blockedKeywordsText, setBlockedKeywordsText] = useState("");
    const [toxicityThreshold, setToxicityThreshold] = useState("0.75");

    const loadAll = useCallback(async (flair = selectedFlair) => {
        if (!slug) return;
        setLoading(true);
        try {
            const comRes = await apiClient.get(`/communities/${slug}`);
            const com = comRes.data?.data;
            setCommunity(com);
            if (com?.automodSettings) {
                setBlockedKeywordsText((com.automodSettings.blockedKeywords || []).join(", "));
                setToxicityThreshold(String(com.automodSettings.aiToxicityThreshold || 0.75));
            }
            const postsRes = await apiClient.get(`/communities/${slug}/posts${flair ? `?flair=${encodeURIComponent(flair)}` : ""}`).catch(() => null);
            setPosts(postsRes?.data?.data || []);

            if (["OWNER", "MODERATOR"].includes(com?.viewerMembership?.role)) {
                const qRes = await apiClient.get(`/communities/${slug}/mod-queue`).catch(() => null);
                if (qRes?.data?.data) setModQueue(qRes.data.data);
            }
        } catch {
            setCommunity(null);
        } finally {
            setLoading(false);
        }
    }, [slug, selectedFlair]);

    useEffect(() => {
        loadAll();
    }, [loadAll, user]);

    const isMember = community?.viewerMembership?.status === "ACTIVE";
    const isMod = ["OWNER", "MODERATOR"].includes(community?.viewerMembership?.role);

    const handleJoinOrLeave = async () => {
        if (!community) return;
        try {
            if (isMember) {
                await apiClient.post(`/communities/${community.slug}/leave`);
                toast("Left community", "info");
            } else {
                const res = await apiClient.post(`/communities/${community.slug}/join`);
                toast(res.data?.message || "Joined community", "success");
            }
            loadAll();
        } catch (err: any) {
            toast(err.response?.data?.message || "Membership action failed", "error");
        }
    };

    const handleModPostAction = async (postId: string, action: string, removalRuleId?: string) => {
        try {
            await apiClient.patch(`/communities/${community.slug}/posts/${postId}/moderate`, {
                action,
                ...(removalRuleId ? { removalRuleId } : {}),
            });
            toast(`Post updated (${action})`, "success");
            loadAll();
        } catch (err: any) {
            toast(err.response?.data?.message || "Moderation failed", "error");
        }
    };

    const handleBanAuthor = async (authorId: string) => {
        if (!authorId) return;
        try {
            await apiClient.patch(`/communities/${community.slug}/members/${authorId}`, {
                status: "BANNED",
                banReason: "Removed by community moderator",
            });
            toast("Member banned from community", "info");
            loadAll();
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not ban user", "error");
        }
    };

    const handleSaveAutomod = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            await apiClient.patch(`/communities/${community.slug}/settings`, {
                automodSettings: {
                    blockedKeywords: blockedKeywordsText.split(",").map((s) => s.trim()).filter(Boolean),
                    aiToxicityThreshold: Number(toxicityThreshold) || 0.75,
                },
            });
            toast("Community automod settings saved", "success");
            loadAll();
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to save automod", "error");
        }
    };

    if (loading) {
        return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>;
    }

    if (!community) {
        return <div className="text-center py-16 text-zinc-400 text-sm">Community not found or private.</div>;
    }

    return (
        <ModuleGuard moduleId="communities">
            <div className="w-full max-w-5xl mx-auto space-y-6">
                {/* Header */}
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            <Users className="w-5 h-5 text-purple-400" />
                            <h1 className="text-xl font-bold text-white">{community.name}</h1>
                            <span className="text-xs text-zinc-500">c/{community.slug}</span>
                        </div>
                        <p className="text-xs text-zinc-400 max-w-xl">{community.description}</p>
                        <p className="text-[11px] text-zinc-500">{community.membersCount || 1} members · {community.visibility}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        {isMod && (
                            <button
                                type="button"
                                onClick={() => setShowModTools((v) => !v)}
                                className="px-3.5 py-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5"
                            >
                                <Shield className="w-3.5 h-3.5" /> Mod Console ({(modQueue.posts?.length || 0) + (modQueue.pendingMembers?.length || 0)})
                            </button>
                        )}
                        {user && (
                            <button
                                type="button"
                                onClick={handleJoinOrLeave}
                                className={`px-4 py-2 rounded-lg text-xs font-semibold ${
                                    isMember ? "bg-white/[0.08] text-white border border-white/15" : "bg-white text-black"
                                }`}
                            >
                                {isMember ? "Joined" : community.viewerMembership?.status === "PENDING" ? "Pending Approval" : "Join Community"}
                            </button>
                        )}
                    </div>
                </div>

                {/* Mod Queue & AI Automod Controls */}
                {isMod && showModTools && (
                    <div className="bg-[#111113]/90 border border-amber-500/25 rounded-xl p-5 space-y-5">
                        <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold">
                            <Settings className="w-4 h-4" /> Community Moderation &amp; AI Automod Thresholds
                        </div>

                        <form onSubmit={handleSaveAutomod} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                            <div className="sm:col-span-2 space-y-1">
                                <label className="text-[11px] text-zinc-400">Blocked Keywords (comma separated)</label>
                                <input
                                    value={blockedKeywordsText}
                                    onChange={(e) => setBlockedKeywordsText(e.target.value)}
                                    placeholder="spamword, giveaway, ..."
                                    className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                                />
                            </div>
                            <div className="flex gap-2 items-end">
                                <div className="flex-1 space-y-1">
                                    <label className="text-[11px] text-zinc-400">AI Toxicity (0.1 - 1.0)</label>
                                    <input
                                        type="number"
                                        step="0.05"
                                        min="0.1"
                                        max="1.0"
                                        value={toxicityThreshold}
                                        onChange={(e) => setToxicityThreshold(e.target.value)}
                                        className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                                    />
                                </div>
                                <button type="submit" className="px-3.5 py-2 rounded-lg bg-amber-400 text-black text-xs font-semibold">Save</button>
                            </div>
                        </form>

                        {modQueue.posts?.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-xs font-semibold text-zinc-300">Flagged Posts Queue ({modQueue.posts.length})</p>
                                {modQueue.posts.map((p: any) => (
                                    <div key={p._id} className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.08] flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-xs text-white truncate">{p.title || p.content}</p>
                                            <p className="text-[10px] text-amber-300">Status: {p.moderationStatus} {p.removalRuleId ? `· Rule ${p.removalRuleId}` : ""}</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleModPostAction(p._id, "approve")}
                                            className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 text-[11px] font-semibold flex items-center gap-1"
                                        >
                                            <Check className="w-3 h-3" /> Approve
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Feed Column */}
                    <div className="lg:col-span-2 space-y-4">
                        {isMember && (
                            <CreatePost
                                communityId={community._id}
                                communityFlairs={community.flairs || []}
                                onSuccess={() => loadAll()}
                            />
                        )}

                        {Array.isArray(community.flairs) && community.flairs.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedFlair("");
                                        loadAll("");
                                    }}
                                    className={`px-3 py-1 rounded-full text-xs ${!selectedFlair ? "bg-white text-black font-semibold" : "bg-white/[0.05] text-zinc-400"}`}
                                >
                                    All Flairs
                                </button>
                                {community.flairs.map((flair: string) => (
                                    <button
                                        key={flair}
                                        type="button"
                                        onClick={() => {
                                            setSelectedFlair(flair);
                                            loadAll(flair);
                                        }}
                                        className={`px-3 py-1 rounded-full text-xs ${selectedFlair === flair ? "bg-white text-black font-semibold" : "bg-white/[0.05] text-zinc-400"}`}
                                    >
                                        {flair}
                                    </button>
                                ))}
                            </div>
                        )}

                        {posts.length === 0 ? (
                            <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-10 text-center text-xs text-zinc-500">
                                {isMember ? "No posts in this community yet. Be the first!" : "Join the community to post here."}
                            </div>
                        ) : (
                            posts.map((post) => (
                                <div key={post._id} className="space-y-1.5">
                                    {(post.isPinnedInCommunity || post.commentsLocked || post.postFlair || isMod) && (
                                        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
                                            <div className="flex items-center gap-2">
                                                {post.isPinnedInCommunity && (
                                                    <span className="text-emerald-400 flex items-center gap-1 font-semibold"><Pin className="w-3 h-3" /> Pinned</span>
                                                )}
                                                {post.commentsLocked && (
                                                    <span className="text-amber-400 flex items-center gap-1 font-semibold"><Lock className="w-3 h-3" /> Comments Locked</span>
                                                )}
                                                {post.postFlair && (
                                                    <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 text-[10px] font-medium">{post.postFlair}</span>
                                                )}
                                            </div>
                                            {isMod && (
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleModPostAction(post._id, post.isPinnedInCommunity ? "unpin" : "pin")}
                                                        className="px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300 hover:text-white flex items-center gap-1"
                                                    >
                                                        <Pin className="w-3 h-3" /> {post.isPinnedInCommunity ? "Unpin" : "Pin"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleModPostAction(post._id, post.commentsLocked ? "unlock_comments" : "lock_comments")}
                                                        className="px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300 hover:text-white flex items-center gap-1"
                                                    >
                                                        <Lock className="w-3 h-3" /> {post.commentsLocked ? "Unlock" : "Lock"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleModPostAction(post._id, "remove", community.rules?.[0] ? `Rule #${community.rules[0].order}` : "Community Rule")}
                                                        className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 flex items-center gap-1"
                                                    >
                                                        <Trash2 className="w-3 h-3" /> Remove
                                                    </button>
                                                    {post.author?._id && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleBanAuthor(post.author._id)}
                                                            className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 flex items-center gap-1"
                                                        >
                                                            <AlertTriangle className="w-3 h-3" /> Ban Author
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    <PostCard
                                        id={post._id}
                                        postType={post.postType}
                                        author={post.author?.name || "Member"}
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
                                </div>
                            ))
                        )}
                    </div>

                    {/* Rules Sidebar */}
                    <div className="space-y-4">
                        <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-3">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Community Rules</h3>
                            {(!community.rules || community.rules.length === 0) ? (
                                <p className="text-xs text-zinc-500">Follow Zuvo community guidelines.</p>
                            ) : (
                                <ol className="space-y-2.5">
                                    {community.rules.map((r: any) => (
                                        <li key={r.order} className="text-xs space-y-0.5 border-b border-white/[0.05] pb-2 last:border-0">
                                            <p className="font-semibold text-white">{r.order}. {r.title}</p>
                                            {r.description && <p className="text-zinc-400 text-[11px]">{r.description}</p>}
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </ModuleGuard>
    );
}
