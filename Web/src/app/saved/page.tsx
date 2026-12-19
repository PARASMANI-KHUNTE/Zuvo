"use client";
import React, { useEffect, useState, useCallback } from "react";
import { Bookmark, RefreshCw } from "lucide-react";
import apiClient from "@/lib/api";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import PostCard from "@/app/components/PostCard";
import PostSkeleton from "@/app/components/PostSkeleton";
import { safeFormatDistance } from "@/lib/date";

export default function SavedBookmarksPage() {
    const { user, isAuthenticated, loading: authLoading } = useAuth();
    const [posts, setPosts] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadSaved = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const savedRes = await apiClient.get("/interactions/saved?limit=30");
            const postIds: string[] = savedRes.data?.data?.postIds || [];
            if (postIds.length === 0) {
                setPosts([]);
                return;
            }
            const results = await Promise.all(
                postIds.map((id) =>
                    apiClient
                        .get(`/blogs/${id}`)
                        .then((r) => r.data?.data || r.data)
                        .catch(() => null)
                )
            );
            setPosts(results.filter(Boolean));
        } catch (err: any) {
            setError(err.response?.data?.message || "Failed to load saved bookmarks.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!authLoading && isAuthenticated) {
            loadSaved();
        } else if (!authLoading) {
            setLoading(false);
        }
    }, [authLoading, isAuthenticated, loadSaved]);

    if (authLoading || loading) {
        return (
            <div className="max-w-2xl mx-auto pt-6 space-y-4">
                <h1 className="text-xl font-bold text-white flex items-center gap-2">
                    <Bookmark className="w-5 h-5" /> Saved Bookmarks
                </h1>
                <PostSkeleton count={3} />
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto pt-4 pb-16 space-y-4">
            <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-white flex items-center gap-2">
                    <Bookmark className="w-5 h-5" /> Saved Bookmarks
                </h1>
                <button onClick={loadSaved} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
            </div>

            {error && (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center justify-between">
                    <span>{error}</span>
                    <button onClick={loadSaved} className="underline">Retry</button>
                </div>
            )}

            {!isAuthenticated ? (
                <div className="bg-zinc-900/40 border border-white/[0.06] rounded-2xl p-10 text-center space-y-3">
                    <Bookmark className="w-8 h-8 text-zinc-600 mx-auto" />
                    <p className="text-sm text-zinc-300 font-medium">Sign in to view your saved posts</p>
                    <Link href="/auth/login" className="inline-flex btn-primary text-xs px-4 py-2">
                        Sign In
                    </Link>
                </div>
            ) : !error && posts.length === 0 ? (
                <div className="bg-zinc-900/40 border border-white/[0.06] rounded-2xl p-10 text-center">
                    <Bookmark className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                    <p className="text-sm text-zinc-300 font-medium">No saved posts yet</p>
                    <p className="text-xs text-zinc-500 mt-1">Bookmark posts from the feed to read them later.</p>
                </div>
            ) : (
                <div className="space-y-4">
                    {posts.map((post) => (
                        <PostCard
                            key={post._id}
                            id={post._id}
                            author={post.author?.username || "Anonymous"}
                            avatar={post.author?.avatar}
                            title={post.title}
                            content={post.content}
                            image={post.image !== "no-photo.jpg" ? post.image : undefined}
                            media={post.media}
                            likes={post.likesCount || 0}
                            comments={post.commentsCount || 0}
                            timestamp={safeFormatDistance(post.createdAt)}
                            initialIsLiked={post.isLiked}
                            initialIsSaved={true}
                            isOwnPost={Boolean((user?.id || user?._id) && (post.author?.id || post.author?._id)) && String(user?.id || user?._id) === String(post.author?.id || post.author?._id)}
                            tags={post.tags}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
