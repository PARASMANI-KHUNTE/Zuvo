"use client";
import React, { useState, useEffect, useCallback } from "react";
import {
    Search,
    TrendingUp,
    Users,
    Hash,
    Loader2,
    LayoutGrid,
    Columns3,
    Play,
    Heart,
    Bookmark,
    ShoppingBag,
    ExternalLink,
    X,
    Share2,
    Sparkles,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";
import { safeImageSrc } from "@/lib/media";

interface ExploreCategory {
    id: string;
    label: string;
}

interface ExplorePin {
    _id: string;
    id: string;
    kind: "pin" | "reel" | "listing";
    targetType: "post" | "listing";
    targetId: string;
    slug?: string;
    title?: string;
    content?: string;
    category?: string;
    listingType?: string;
    priceLabel?: string;
    locationLabel?: string;
    mediaUrl: string;
    mediaType: "image" | "video";
    aspectRatio?: "tall" | "portrait" | "square" | "wide";
    tags?: string[];
    author?: {
        _id?: string;
        id?: string;
        name?: string;
        username?: string;
        avatar?: string;
        isVerified?: boolean;
    } | null;
    likesCount: number;
    commentsCount: number;
    isLiked?: boolean;
    isSaved?: boolean;
    createdAt?: string;
}

interface Trend {
    tag: string;
    postsCount: number;
    title?: string;
}

interface SuggestedUser {
    id: string;
    _id?: string;
    username: string;
    name: string;
    avatar?: string;
    bio?: string;
    isFollowing?: boolean;
}

const DEFAULT_CATEGORIES: ExploreCategory[] = [
    { id: "all", label: "For You" },
    { id: "design", label: "Design & UI" },
    { id: "photography", label: "Photography" },
    { id: "architecture", label: "Systems & Arch" },
    { id: "ai", label: "AI & Agents" },
    { id: "art", label: "3D & Creative" },
    { id: "shorts", label: "Video Reels" },
    { id: "marketplace", label: "Shop & Finds" },
];

const ASPECT_CLASSES: Record<string, string> = {
    tall: "aspect-[3/5]",
    portrait: "aspect-[4/5]",
    square: "aspect-square",
    wide: "aspect-[4/3]",
};

export default function ExplorePage() {
    const router = useRouter();
    const { user: currentUser } = useAuth();
    const { isModuleEnabled } = useWorkspace();
    const { toast } = useToast();
    const exploreEnabled = isModuleEnabled("explore");

    const [searchQuery, setSearchQuery] = useState("");
    const [viewMode, setViewMode] = useState<"pinterest" | "instagram">("pinterest");
    const [activeCategory, setActiveCategory] = useState<string>("all");
    const [categories, setCategories] = useState<ExploreCategory[]>(DEFAULT_CATEGORIES);

    const [pins, setPins] = useState<ExplorePin[]>([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);

    const [trending, setTrending] = useState<Trend[]>([]);
    const [suggested, setSuggested] = useState<SuggestedUser[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});
    const [selectedPin, setSelectedPin] = useState<ExplorePin | null>(null);

    const fetchDiscovery = useCallback(
        async (cat: string, pageNum = 1, append = false, signal?: AbortSignal) => {
            try {
                if (pageNum === 1 && !append) {
                    setLoading(true);
                    setError(null);
                } else {
                    setLoadingMore(true);
                }

                const requests: Promise<any>[] = [
                    apiClient.get(`/search/explore?category=${encodeURIComponent(cat)}&page=${pageNum}&limit=24`, { signal }),
                ];
                if (!append && pageNum === 1) {
                    requests.push(
                        apiClient.get("/search/trending", { signal }),
                        apiClient.get("/search/suggested-users", { signal })
                    );
                }

                const results = await Promise.all(requests);
                const exploreRes = results[0];
                const incoming: ExplorePin[] = exploreRes.data?.data || [];
                setPins((prev) => (append ? [...prev, ...incoming] : incoming));
                setHasMore(Boolean(exploreRes.data?.hasMore));
                setPage(pageNum);
                if (Array.isArray(exploreRes.data?.categories) && exploreRes.data.categories.length > 0) {
                    setCategories(exploreRes.data.categories);
                }

                if (results[1]?.data?.success) setTrending(results[1].data.data || []);
                if (results[2]?.data?.success) setSuggested(results[2].data.data || []);
            } catch (err: any) {
                if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
                console.error("Failed to fetch discovery data", err);
                if (!append) {
                    setError(err?.response?.data?.message || "Failed to load explore feed");
                } else {
                    toast("Could not load more items", "error");
                }
            } finally {
                setLoading(false);
                setLoadingMore(false);
            }
        },
        [toast]
    );

    useEffect(() => {
        if (!exploreEnabled) {
            setLoading(false);
            return;
        }
        const abortController = new AbortController();
        fetchDiscovery(activeCategory, 1, false, abortController.signal);
        return () => abortController.abort();
    }, [fetchDiscovery, activeCategory, exploreEnabled]);

    const handleFollow = async (targetUser: SuggestedUser) => {
        const userId = targetUser._id || targetUser.id;
        if (!userId) return;
        if (!currentUser) {
            toast("Sign in to follow creators", "info");
            router.push("/auth/login");
            return;
        }
        const wasFollowing = followingMap[userId];
        setFollowingMap((prev) => ({ ...prev, [userId]: !wasFollowing }));
        try {
            await apiClient.post("/interactions/follow", { userId });
        } catch {
            setFollowingMap((prev) => ({ ...prev, [userId]: wasFollowing }));
            toast("Could not update follow status", "error");
        }
    };

    const handleToggleSave = async (pin: ExplorePin, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (!currentUser) {
            toast("Sign in to save pins to your collection", "info");
            router.push("/auth/login");
            return;
        }
        const nextSaved = !pin.isSaved;
        const update = (p: ExplorePin) => (p._id === pin._id ? { ...p, isSaved: nextSaved } : p);
        setPins((prev) => prev.map(update));
        setSelectedPin((prev) => (prev && prev._id === pin._id ? { ...prev, isSaved: nextSaved } : prev));
        try {
            if (pin.targetType === "listing") {
                await apiClient.post(`/marketplace/${pin.targetId}/save`);
            } else {
                await apiClient.post("/interactions/save", { postId: pin.targetId });
            }
            toast(nextSaved ? "Saved to bookmarks" : "Removed from saved", "success");
        } catch {
            const revert = (p: ExplorePin) => (p._id === pin._id ? { ...p, isSaved: !nextSaved } : p);
            setPins((prev) => prev.map(revert));
            setSelectedPin((prev) => (prev && prev._id === pin._id ? { ...prev, isSaved: !nextSaved } : prev));
            toast("Failed to update bookmark", "error");
        }
    };

    const handleToggleLike = async (pin: ExplorePin, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (pin.targetType !== "post") return;
        if (!currentUser) {
            toast("Sign in to like pins", "info");
            router.push("/auth/login");
            return;
        }
        const nextLiked = !pin.isLiked;
        const delta = nextLiked ? 1 : -1;
        const update = (p: ExplorePin) =>
            p._id === pin._id
                ? { ...p, isLiked: nextLiked, likesCount: Math.max(0, (p.likesCount || 0) + delta) }
                : p;
        setPins((prev) => prev.map(update));
        setSelectedPin((prev) =>
            prev && prev._id === pin._id
                ? { ...prev, isLiked: nextLiked, likesCount: Math.max(0, (prev.likesCount || 0) + delta) }
                : prev
        );
        try {
            await apiClient.post("/interactions/like", { postId: pin.targetId });
        } catch {
            const revert = (p: ExplorePin) =>
                p._id === pin._id
                    ? { ...p, isLiked: !nextLiked, likesCount: Math.max(0, (p.likesCount || 0) - delta) }
                    : p;
            setPins((prev) => prev.map(revert));
            setSelectedPin((prev) =>
                prev && prev._id === pin._id
                    ? { ...prev, isLiked: !nextLiked, likesCount: Math.max(0, (prev.likesCount || 0) - delta) }
                    : prev
            );
        }
    };

    const handleSharePin = async (pin: ExplorePin) => {
        const path = pin.targetType === "listing" ? `/marketplace/${pin.targetId}` : `/post/${pin.targetId}`;
        const url = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
        try {
            await navigator.clipboard.writeText(url);
            toast("Link copied to clipboard!", "success");
        } catch {
            toast(path, "info");
        }
    };

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchQuery.trim()) {
            router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
        }
    };

    if (!exploreEnabled) {
        return <ModuleGuard moduleId="explore">{null}</ModuleGuard>;
    }

    return (
        <div className="w-full max-w-7xl mx-auto space-y-6 pb-10">
            {/* Sticky Search + View Toggle + Category Chips */}
            <div className="sticky top-16 z-20 bg-background/85 backdrop-blur-xl py-3 -mx-2 px-2 space-y-3 border-b border-white/[0.06]">
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                    <form onSubmit={handleSearch} className="relative flex-1 group">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-white transition-colors" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search visual pins, ideas, creators, or #tags..."
                            className="w-full bg-[#111113]/90 border border-white/[0.08] hover:border-white/[0.16] focus:border-white/35 rounded-full py-2.5 pl-10 pr-4 text-xs text-white placeholder-zinc-500 outline-none transition-all"
                        />
                    </form>

                    {/* Pinterest Masonry vs Instagram Mosaic Switch */}
                    <div className="inline-flex items-center p-1 rounded-full bg-[#111113] border border-white/[0.08] self-end sm:self-auto">
                        <button
                            type="button"
                            onClick={() => setViewMode("pinterest")}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                                viewMode === "pinterest"
                                    ? "bg-white text-black shadow-sm"
                                    : "text-zinc-400 hover:text-white"
                            }`}
                        >
                            <Columns3 className="w-3.5 h-3.5" /> Pinterest
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode("instagram")}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                                viewMode === "instagram"
                                    ? "bg-white text-black shadow-sm"
                                    : "text-zinc-400 hover:text-white"
                            }`}
                        >
                            <LayoutGrid className="w-3.5 h-3.5" /> Instagram
                        </button>
                    </div>
                </div>

                {/* Category Filter Pills */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {categories.map((cat) => {
                        const active = activeCategory === cat.id;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => setActiveCategory(cat.id)}
                                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all border ${
                                    active
                                        ? "bg-white text-black border-white"
                                        : "bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:bg-white/[0.09] hover:text-white"
                                }`}
                            >
                                {cat.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Trending Hashtags Ribbon */}
            {trending.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 whitespace-nowrap mr-1">
                        <TrendingUp className="w-3.5 h-3.5 text-rose-400" /> Trending:
                    </span>
                    {trending.map((trend) => (
                        <button
                            key={trend.tag}
                            type="button"
                            onClick={() => router.push(`/search?q=${encodeURIComponent(trend.tag)}`)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#111113]/90 border border-white/[0.08] hover:border-white/25 text-xs text-zinc-300 hover:text-white whitespace-nowrap transition-colors"
                        >
                            <Hash className="w-3 h-3 text-zinc-500" />
                            <span>{trend.tag}</span>
                            <span className="text-[10px] text-zinc-500 ml-0.5">{trend.postsCount}</span>
                        </button>
                    ))}
                </div>
            )}

            {/* Horizontal Suggested Creators Strip */}
            {suggested.length > 0 && (
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                            <Users className="w-3.5 h-3.5 text-zinc-400" /> Creators to Discover
                        </span>
                        <Link href="/search?q=a&type=users" className="text-[11px] text-zinc-400 hover:text-white">
                            See all
                        </Link>
                    </div>
                    <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                        {suggested.map((creator) => {
                            const cid = creator._id || creator.id;
                            const isFollowing = Boolean(followingMap[cid] ?? creator.isFollowing);
                            return (
                                <div
                                    key={cid}
                                    className="min-w-[185px] max-w-[185px] bg-[#111113]/85 border border-white/[0.08] rounded-2xl p-3.5 flex flex-col items-center text-center gap-2 hover:border-white/20 transition-all"
                                >
                                    <Link href={`/profile/${creator.username}`} className="flex flex-col items-center gap-1.5">
                                        <div className="w-12 h-12 rounded-full p-0.5 bg-gradient-to-tr from-rose-500 via-amber-400 to-violet-500">
                                            <div className="w-full h-full rounded-full overflow-hidden bg-zinc-900 relative">
                                                <Image
                                                    src={safeImageSrc(creator.avatar, `https://api.dicebear.com/7.x/avataaars/svg?seed=${creator.username}`)}
                                                    alt={creator.name}
                                                    fill
                                                    unoptimized
                                                    className="object-cover"
                                                />
                                            </div>
                                        </div>
                                        <p className="text-xs font-semibold text-white truncate max-w-[155px]">{creator.name}</p>
                                        <p className="text-[11px] text-zinc-500 truncate max-w-[155px]">@{creator.username}</p>
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={() => handleFollow(creator)}
                                        className={`w-full py-1.5 rounded-full text-[11px] font-semibold transition-all ${
                                            isFollowing
                                                ? "bg-white/[0.08] text-zinc-200 hover:bg-white/[0.14]"
                                                : "bg-white text-black hover:bg-zinc-200"
                                        }`}
                                    >
                                        {isFollowing ? "Following" : "Follow"}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Main Visual Discovery Feed */}
            {loading ? (
                <div className="columns-2 md:columns-3 xl:columns-4 gap-4 space-y-4">
                    {Array.from({ length: 8 }).map((_, idx) => (
                        <div
                            key={idx}
                            className={`break-inside-avoid rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse ${
                                idx % 3 === 0 ? "h-80" : idx % 2 === 0 ? "h-64" : "h-52"
                            }`}
                        />
                    ))}
                </div>
            ) : error ? (
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-2xl p-8 text-center space-y-3 max-w-lg mx-auto">
                    <p className="text-rose-400 text-xs font-medium">{error}</p>
                    <button
                        type="button"
                        onClick={() => fetchDiscovery(activeCategory, 1, false)}
                        className="btn-secondary !text-xs !py-1.5 !px-4"
                    >
                        Retry
                    </button>
                </div>
            ) : pins.length === 0 ? (
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-2xl p-12 text-center space-y-3">
                    <Sparkles className="w-6 h-6 text-zinc-500 mx-auto" />
                    <p className="text-sm font-medium text-zinc-200">No visual pins in this category yet</p>
                    <p className="text-xs text-zinc-500">Switch categories or share a post with photos or video.</p>
                </div>
            ) : viewMode === "pinterest" ? (
                /* PINTEREST MASONRY GRID */
                <div className="columns-2 md:columns-3 xl:columns-4 gap-4 space-y-4">
                    {pins.map((pin) => {
                        const aspectClass = ASPECT_CLASSES[pin.aspectRatio || "portrait"] || "aspect-[4/5]";
                        return (
                            <div
                                key={pin._id}
                                onClick={() => setSelectedPin(pin)}
                                className="break-inside-avoid group cursor-pointer space-y-2"
                            >
                                <div className={`relative w-full overflow-hidden rounded-2xl bg-zinc-900 border border-white/[0.08] ${aspectClass}`}>
                                    {pin.mediaType === "video" ? (
                                        <video
                                            src={pin.mediaUrl}
                                            muted
                                            loop
                                            playsInline
                                            preload="metadata"
                                            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.pause();
                                                e.currentTarget.currentTime = 0;
                                            }}
                                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                        />
                                    ) : (
                                        <Image
                                            src={safeImageSrc(pin.mediaUrl, "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80")}
                                            alt={pin.title || "Explore pin"}
                                            fill
                                            unoptimized
                                            className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                                        />
                                    )}

                                    {/* Type Badges */}
                                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-10">
                                        {pin.mediaType === "video" && (
                                            <span className="px-2 py-1 rounded-full bg-black/65 backdrop-blur-md text-white text-[10px] font-semibold flex items-center gap-1">
                                                <Play className="w-3 h-3 fill-white" /> Reel
                                            </span>
                                        )}
                                        {pin.targetType === "listing" && (
                                            <span className="px-2.5 py-1 rounded-full bg-amber-500/90 text-black text-[10px] font-bold flex items-center gap-1">
                                                <ShoppingBag className="w-3 h-3" /> {pin.priceLabel}
                                            </span>
                                        )}
                                    </div>

                                    {/* Pinterest Save Pill on Hover */}
                                    <button
                                        type="button"
                                        onClick={(e) => handleToggleSave(pin, e)}
                                        className={`absolute top-2.5 right-2.5 z-10 px-3 py-1.5 rounded-full text-xs font-semibold transition-all shadow-lg ${
                                            pin.isSaved
                                                ? "bg-zinc-900/90 text-white border border-white/25 opacity-100"
                                                : "bg-rose-600 hover:bg-rose-500 text-white opacity-0 group-hover:opacity-100"
                                        }`}
                                    >
                                        {pin.isSaved ? "Saved" : "Save"}
                                    </button>

                                    {/* Hover Gradient & Quick Stats */}
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-end p-3">
                                        <div className="flex items-center justify-between gap-2 text-white">
                                            <span className="text-[11px] font-medium truncate">
                                                {pin.locationLabel || (pin.tags?.[0] ? `#${pin.tags[0]}` : "Discover")}
                                            </span>
                                            <div className="flex items-center gap-2">
                                                {pin.targetType === "post" && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleToggleLike(pin, e)}
                                                        className="flex items-center gap-1 px-2 py-1 rounded-full bg-black/50 hover:bg-black/80 text-[11px]"
                                                    >
                                                        <Heart className={`w-3.5 h-3.5 ${pin.isLiked ? "fill-rose-500 text-rose-500" : ""}`} />
                                                        {pin.likesCount}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Pin Caption + Creator */}
                                <div className="px-1 space-y-1">
                                    {(pin.title || pin.content) && (
                                        <p className="text-xs font-medium text-zinc-200 line-clamp-2 leading-snug">
                                            {pin.title || pin.content}
                                        </p>
                                    )}
                                    {pin.author && (
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-4 h-4 rounded-full overflow-hidden bg-zinc-800 relative flex-shrink-0">
                                                <Image
                                                    src={safeImageSrc(pin.author.avatar, `https://api.dicebear.com/7.x/avataaars/svg?seed=${pin.author.username || "z"}`)}
                                                    alt={pin.author.username || "creator"}
                                                    fill
                                                    unoptimized
                                                    className="object-cover"
                                                />
                                            </div>
                                            <span className="text-[11px] text-zinc-400 truncate">
                                                {pin.author.name || `@${pin.author.username}`}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                /* INSTAGRAM EXPLORE MOSAIC GRID */
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 auto-rows-[130px] sm:auto-rows-[210px] lg:auto-rows-[250px] grid-flow-dense">
                    {pins.map((pin, idx) => {
                        const isHeroTile = idx % 10 === 2 || idx % 10 === 5;
                        return (
                            <div
                                key={pin._id}
                                onClick={() => setSelectedPin(pin)}
                                className={`relative group cursor-pointer overflow-hidden rounded-lg sm:rounded-xl bg-zinc-900 border border-white/[0.06] ${
                                    isHeroTile ? "col-span-2 row-span-2" : "col-span-1 row-span-1"
                                }`}
                            >
                                {pin.mediaType === "video" ? (
                                    <video
                                        src={pin.mediaUrl}
                                        muted
                                        loop
                                        playsInline
                                        preload="metadata"
                                        onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.pause();
                                            e.currentTarget.currentTime = 0;
                                        }}
                                        className="w-full h-full object-cover"
                                    />
                                ) : (
                                    <Image
                                        src={safeImageSrc(pin.mediaUrl, "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80")}
                                        alt={pin.title || "Explore post"}
                                        fill
                                        unoptimized
                                        className="object-cover transition-transform duration-300 group-hover:scale-105"
                                    />
                                )}

                                <div className="absolute top-2 right-2 flex items-center gap-1">
                                    {pin.mediaType === "video" && (
                                        <span className="p-1.5 rounded-full bg-black/60 text-white">
                                            <Play className="w-3.5 h-3.5 fill-white" />
                                        </span>
                                    )}
                                    {pin.targetType === "listing" && (
                                        <span className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-bold">
                                            {pin.priceLabel}
                                        </span>
                                    )}
                                </div>

                                {/* IG Hover Stats Overlay */}
                                <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 text-white p-3 text-center">
                                    <div className="flex items-center gap-4 text-xs font-bold">
                                        <span className="flex items-center gap-1">
                                            <Heart className={`w-4 h-4 ${pin.isLiked ? "fill-rose-500 text-rose-500" : "fill-white"}`} />
                                            {pin.likesCount}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <Bookmark className={`w-4 h-4 ${pin.isSaved ? "fill-amber-400 text-amber-400" : "fill-white"}`} />
                                            {pin.isSaved ? "Saved" : "Save"}
                                        </span>
                                    </div>
                                    {pin.title && (
                                        <p className="text-[11px] text-zinc-200 line-clamp-2 max-w-[90%]">{pin.title}</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Pagination */}
            {hasMore && !loading && (
                <div className="flex justify-center pt-4">
                    <button
                        type="button"
                        disabled={loadingMore}
                        onClick={() => fetchDiscovery(activeCategory, page + 1, true)}
                        className="px-6 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-white flex items-center gap-2 transition-all"
                    >
                        {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {loadingMore ? "Loading..." : "Load More Inspiration"}
                    </button>
                </div>
            )}

            {/* Pinterest / Instagram Split Lightbox Modal */}
            {selectedPin && (
                <div
                    className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
                    onClick={() => setSelectedPin(null)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-[#111113] border border-white/[0.12] rounded-3xl overflow-hidden max-w-4xl w-full max-h-[90vh] grid grid-cols-1 md:grid-cols-2 shadow-2xl"
                    >
                        {/* Media Canvas */}
                        <div className="relative bg-black min-h-[280px] sm:min-h-[420px] flex items-center justify-center">
                            {selectedPin.mediaType === "video" ? (
                                <video
                                    src={selectedPin.mediaUrl}
                                    controls
                                    autoPlay
                                    playsInline
                                    className="w-full h-full max-h-[75vh] object-contain"
                                />
                            ) : (
                                <Image
                                    src={safeImageSrc(selectedPin.mediaUrl, "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1000&q=80")}
                                    alt={selectedPin.title || "Pin preview"}
                                    fill
                                    unoptimized
                                    className="object-contain"
                                />
                            )}
                        </div>

                        {/* Pin Details Sidebar */}
                        <div className="p-5 sm:p-6 flex flex-col justify-between gap-4 overflow-y-auto max-h-[85vh]">
                            <div className="space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleToggleSave(selectedPin)}
                                            className={`px-4 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
                                                selectedPin.isSaved
                                                    ? "bg-white text-black"
                                                    : "bg-rose-600 hover:bg-rose-500 text-white"
                                            }`}
                                        >
                                            <Bookmark className={`w-3.5 h-3.5 ${selectedPin.isSaved ? "fill-black" : ""}`} />
                                            {selectedPin.isSaved ? "Saved" : "Save Pin"}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleSharePin(selectedPin)}
                                            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200"
                                            title="Copy link"
                                        >
                                            <Share2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedPin(null)}
                                        className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                {selectedPin.targetType === "listing" && (
                                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold">
                                        <ShoppingBag className="w-3.5 h-3.5" />
                                        {selectedPin.priceLabel} · {selectedPin.locationLabel}
                                    </div>
                                )}

                                {selectedPin.title && (
                                    <h2 className="text-lg font-bold text-white leading-snug">{selectedPin.title}</h2>
                                )}
                                {selectedPin.content && (
                                    <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-line">
                                        {selectedPin.content}
                                    </p>
                                )}

                                {Array.isArray(selectedPin.tags) && selectedPin.tags.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {selectedPin.tags.map((t) => (
                                            <button
                                                key={t}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedPin(null);
                                                    router.push(`/search?q=${encodeURIComponent(t)}`);
                                                }}
                                                className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-zinc-300"
                                            >
                                                #{t}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {selectedPin.author && (
                                    <Link
                                        href={`/profile/${selectedPin.author.username || ""}`}
                                        onClick={() => setSelectedPin(null)}
                                        className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] hover:border-white/20"
                                    >
                                        <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800 relative flex-shrink-0">
                                            <Image
                                                src={safeImageSrc(selectedPin.author.avatar, `https://api.dicebear.com/7.x/avataaars/svg?seed=${selectedPin.author.username || "z"}`)}
                                                alt={selectedPin.author.name || "Creator"}
                                                fill
                                                unoptimized
                                                className="object-cover"
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-white truncate">{selectedPin.author.name || "Creator"}</p>
                                            <p className="text-[11px] text-zinc-400 truncate">@{selectedPin.author.username}</p>
                                        </div>
                                    </Link>
                                )}
                            </div>

                            <div className="flex items-center justify-between gap-3 pt-4 border-t border-white/[0.08]">
                                {selectedPin.targetType === "post" ? (
                                    <button
                                        type="button"
                                        onClick={() => handleToggleLike(selectedPin)}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white"
                                    >
                                        <Heart className={`w-3.5 h-3.5 ${selectedPin.isLiked ? "fill-rose-500 text-rose-500" : ""}`} />
                                        {selectedPin.likesCount} Likes
                                    </button>
                                ) : (
                                    <span className="text-xs text-zinc-400">Verified Zuvo Marketplace Pin</span>
                                )}

                                <Link
                                    href={
                                        selectedPin.targetType === "listing"
                                            ? `/marketplace/${selectedPin.targetId}`
                                            : `/post/${selectedPin.targetId}`
                                    }
                                    onClick={() => setSelectedPin(null)}
                                    className="px-4 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-zinc-200 flex items-center gap-1.5"
                                >
                                    {selectedPin.targetType === "listing" ? "View Listing" : "Open Full Post"}
                                    <ExternalLink className="w-3.5 h-3.5" />
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
