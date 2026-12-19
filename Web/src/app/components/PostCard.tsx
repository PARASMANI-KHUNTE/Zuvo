"use client";
import React, { useState, useRef, useEffect } from "react";
import { Heart, MessageCircle, Share2, MoreHorizontal, Bookmark, EyeOff, Edit3, Trash2, Flag, Repeat2, CheckCircle2, Layers, BarChart2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import Image from "next/image";
import apiClient from "@/lib/api";
import { safeImageSrc, safeHref } from "@/lib/media";
import { useToast } from "@/context/ToastContext";
import { useConfirm } from "@/context/ConfirmationContext";
import { PostPoll } from "@/hooks/usePosts";
import ReportModal from "@/app/components/ReportModal";
import CreatorInsightsModal from "@/app/components/CreatorInsightsModal";

interface PostCardProps {
    id: string;
    postType?: "article" | "micro" | "thread" | "poll" | "repost";
    author: string;
    avatar?: string;
    title?: string;
    content?: string;
    image?: string;
    media?: Array<{ url: string; type: string; publicId: string }>;
    likes: number;
    comments: number;
    reposts?: number;
    timestamp: string;
    initialIsLiked?: boolean;
    initialIsSaved?: boolean;
    isOwnPost?: boolean;
    tags?: string[];
    poll?: PostPoll;
    viewerPollVote?: string | null;
    quotedPost?: any;
    repostOfPost?: any;
    threadRootId?: string | null;
    threadOrder?: number;
    onDelete?: (id: string) => void;
    onRepostSuccess?: () => void;
}

const PostCard = React.memo(function PostCard({
    id,
    postType = "article",
    author,
    avatar,
    title,
    content = "",
    image,
    media = [],
    likes: initialLikes = 0,
    comments = 0,
    reposts: initialReposts = 0,
    timestamp,
    initialIsLiked = false,
    initialIsSaved = false,
    isOwnPost = false,
    tags = [],
    poll: initialPoll,
    viewerPollVote: initialPollVote = null,
    quotedPost,
    repostOfPost,
    threadRootId,
    threadOrder = 0,
    onDelete,
    onRepostSuccess
}: PostCardProps) {
    const router = useRouter();
    const { toast } = useToast();
    const { confirm } = useConfirm();
    const [likes, setLikes] = useState(initialLikes);
    const [isLiked, setIsLiked] = useState(initialIsLiked);
    const [isSaved, setIsSaved] = useState(initialIsSaved);
    const [reposts, setReposts] = useState(initialReposts);
    const [pollState, setPollState] = useState<PostPoll | undefined>(initialPoll);
    const [votedOptionId, setVotedOptionId] = useState<string | null>(initialPollVote);
    const [votingPoll, setVotingPoll] = useState(false);
    const [repostMenuOpen, setRepostMenuOpen] = useState(false);
    const [quoteText, setQuoteText] = useState("");
    const [liking, setLiking] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [reportOpen, setReportOpen] = useState(false);
    const [insightsOpen, setInsightsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => { setLikes(initialLikes); }, [initialLikes]);
    useEffect(() => { setIsLiked(initialIsLiked); }, [initialIsLiked]);
    useEffect(() => { setIsSaved(initialIsSaved); }, [initialIsSaved]);
    useEffect(() => { setReposts(initialReposts); }, [initialReposts]);
    useEffect(() => { setPollState(initialPoll); }, [initialPoll]);
    useEffect(() => { setVotedOptionId(initialPollVote); }, [initialPollVote]);

    const handlePollVote = async (e: React.MouseEvent, optionId: string) => {
        e.stopPropagation();
        if (votingPoll || votedOptionId) return;
        setVotingPoll(true);
        try {
            const res = await apiClient.post(`/blogs/${id}/vote`, { optionId });
            if (res.data?.success && res.data?.data) {
                setPollState(res.data.data.poll);
                setVotedOptionId(res.data.data.viewerPollVote || optionId);
                toast("Vote recorded!", "success");
            }
        } catch (err: any) {
            toast(err?.response?.data?.message || "Could not submit vote", "error");
        } finally {
            setVotingPoll(false);
        }
    };

    const handleRepost = async (e: React.MouseEvent, withQuote = false) => {
        e.stopPropagation();
        try {
            await apiClient.post(`/blogs/${id}/repost`, withQuote ? { quoteContent: quoteText.trim() } : {});
            setReposts((r) => r + 1);
            setRepostMenuOpen(false);
            setQuoteText("");
            toast(withQuote ? "Quote post published!" : "Reposted!", "success");
            onRepostSuccess?.();
        } catch (err: any) {
            toast(err?.response?.data?.message || "Failed to repost", "error");
        }
    };

    // Close menu on click outside
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setShowMenu(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleLike = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (liking) return;

        setLiking(true);
        const prevLikes = likes;
        const prevIsLiked = isLiked;
        setLikes(prev => isLiked ? prev - 1 : prev + 1);
        setIsLiked(!isLiked);

        try {
            const res = await apiClient.post("/interactions/like", { postId: id, action: prevIsLiked ? "unlike" : "like" });
            if (res.data.success && typeof res.data.data?.likes === "number") {
                setLikes(res.data.data.likes);
            }
        } catch (err) {
            setLikes(prevLikes);
            setIsLiked(prevIsLiked);
        } finally {
            setLiking(false);
        }
    };

    const handleShare = async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            const res = await apiClient.get(`/interactions/share/${id}`);
            if (res.data.success && navigator.share) {
                await navigator.share({
                    title: `Check out this post by ${author}`,
                    url: res.data.data.shareUrl || window.location.href,
                });
            } else if (res.data.success) {
                await navigator.clipboard.writeText(res.data.data.shareUrl || `${window.location.origin}/post/${id}`);
                toast("Link copied to clipboard", "success");
            }
        } catch (err) {
            toast("Failed to share", "error");
        }
    };

    const handleSavePost = async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            const res = await apiClient.post("/interactions/save", { postId: id });
            if (res.data.success) {
                const savedState = Boolean(res.data?.isSaved ?? res.data?.data?.isSaved);
                setIsSaved(savedState);
                toast(savedState ? "Saved to bookmarks" : "Removed from bookmarks", "info");
            }
        } catch (err) {
            toast("Failed to update bookmark", "error");
        } finally {
            setShowMenu(false);
        }
    };

    const handleHidePost = async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            const res = await apiClient.post("/interactions/hide", { postId: id });
            if (res.data.success) {
                setHidden(true);
                toast("Post hidden from feed", "info");
            }
        } catch (err) {
            toast("Failed to hide post", "error");
        } finally {
            setShowMenu(false);
        }
    };

    const handleDelete = async (e: React.MouseEvent) => {
        e.stopPropagation();
        setShowMenu(false);

        const ok = await confirm({
            title: "Delete post?",
            message: "Are you sure you want to delete this post? This action cannot be undone.",
            confirmText: "Delete",
            cancelText: "Cancel",
            type: "danger"
        });

        if (ok) {
            try {
                const res = await apiClient.delete(`/blogs/${id}`);
                if (res.data.success && onDelete) {
                    onDelete(id);
                    toast("Post deleted successfully", "success");
                } else {
                    setHidden(true);
                    toast("Post removed from view", "info");
                }
            } catch (err) {
                toast("Failed to delete post", "error");
            }
        }
    };

    const handleEdit = (e: React.MouseEvent) => {
        e.stopPropagation();
        setShowMenu(false);
        router.push(`/post/${id}/edit`);
    };

    const renderContentWithLinks = (text?: string) => {
        if (!text) return null;
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        return text.split(urlRegex).map((part, i) => {
            if (part.match(urlRegex)) {
                return (
                    <a
                        key={i}
                        href={part}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-zinc-300 underline underline-offset-2 hover:text-white"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {part}
                    </a>
                );
            }
            return part;
        });
    };

    if (hidden) return null;

    return (
        <>
        <article
            onClick={() => router.push(`/post/${id}`)}
            className="bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] hover:border-white/[0.16] rounded-xl p-5 space-y-3 transition-all cursor-pointer relative"
        >
            {/* Header */}
            {(repostOfPost || postType === "thread" || threadRootId) && (
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    {repostOfPost ? (
                        <>
                            <Repeat2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>@{author} reposted</span>
                        </>
                    ) : (
                        <>
                            <Layers className="w-3.5 h-3.5 text-sky-400" />
                            <span>Thread · Part {(threadOrder || 0) + 1}</span>
                        </>
                    )}
                </div>
            )}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-zinc-800 border border-white/10 overflow-hidden relative flex-shrink-0">
                        {(() => {
                            const avatarUrl = safeImageSrc(avatar, "");
                            return avatarUrl ? (
                                <Image src={avatarUrl} alt={author} fill unoptimized className="object-cover" />
                            ) : (
                                <span className="w-full h-full flex items-center justify-center text-[11px] font-semibold text-zinc-300">
                                    {(author?.[0] || "Z").toUpperCase()}
                                </span>
                            );
                        })()}
                    </div>
                    <div>
                        <h4 className="font-medium text-xs text-white leading-tight">{author}</h4>
                        <p className="text-[11px] text-zinc-500">{timestamp}</p>
                    </div>
                </div>

                {/* Dropdown Menu */}
                <div className="relative" ref={menuRef}>
                    <button
                        onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
                        className="text-zinc-500 hover:text-zinc-200 p-1.5 rounded-md hover:bg-white/[0.06] transition-colors"
                        title="Options"
                    >
                        <MoreHorizontal className="w-4 h-4" />
                    </button>

                    <AnimatePresence>
                        {showMenu && (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                className="absolute right-0 top-8 w-44 py-1.5 bg-[#18181b] border border-white/[0.1] rounded-lg shadow-2xl z-20 flex flex-col overflow-hidden text-xs"
                            >
                                <button
                                    onClick={handleSavePost}
                                    className="flex items-center gap-2.5 px-3 py-1.5 text-zinc-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                                >
                                    <Bookmark className="w-3.5 h-3.5" />
                                    <span>{isSaved ? "Saved" : "Bookmark"}</span>
                                </button>
                                <button
                                    onClick={handleHidePost}
                                    className="flex items-center gap-2.5 px-3 py-1.5 text-zinc-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                                >
                                    <EyeOff className="w-3.5 h-3.5" />
                                    <span>Not Interested</span>
                                </button>
                                {!isOwnPost && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setShowMenu(false);
                                            setReportOpen(true);
                                        }}
                                        className="flex items-center gap-2.5 px-3 py-1.5 text-amber-300 hover:bg-white/[0.06] transition-colors text-left"
                                    >
                                        <Flag className="w-3.5 h-3.5" />
                                        <span>Report</span>
                                    </button>
                                )}
                                {isOwnPost && (
                                    <>
                                        <div className="h-px bg-white/[0.08] my-1" />
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setShowMenu(false);
                                                setInsightsOpen(true);
                                            }}
                                            className="flex items-center gap-2.5 px-3 py-1.5 text-emerald-300 hover:bg-white/[0.06] transition-colors text-left"
                                        >
                                            <BarChart2 className="w-3.5 h-3.5" />
                                            <span>Post Insights</span>
                                        </button>
                                        <button
                                            onClick={handleEdit}
                                            className="flex items-center gap-2.5 px-3 py-1.5 text-zinc-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                                        >
                                            <Edit3 className="w-3.5 h-3.5" />
                                            <span>Edit</span>
                                        </button>
                                        <button
                                            onClick={handleDelete}
                                            className="flex items-center gap-2.5 px-3 py-1.5 text-rose-400 hover:bg-rose-500/10 transition-colors text-left"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>Delete</span>
                                        </button>
                                    </>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            {/* Content & Media */}
            <div className="space-y-2.5">
                {title ? (
                    <h2 className="text-zinc-100 font-semibold text-xs leading-snug">
                        {title}
                    </h2>
                ) : null}
                {content ? (
                    <p className="text-zinc-200 text-xs leading-relaxed whitespace-pre-wrap font-normal">
                        {renderContentWithLinks(content)}
                    </p>
                ) : null}

                {/* Interactive Poll Card */}
                {pollState?.options?.length ? (
                    <div
                        className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {pollState.options.map((opt) => {
                            const total = Math.max(0, pollState.totalVotes || 0);
                            const pct = total > 0 ? Math.round((opt.votesCount / total) * 100) : 0;
                            const isMine = votedOptionId === opt.id;
                            const showResults = Boolean(votedOptionId) || Boolean(pollState.expiresAt && new Date(pollState.expiresAt).getTime() <= Date.now());
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    disabled={votingPoll || showResults}
                                    onClick={(e) => handlePollVote(e, opt.id)}
                                    className={`w-full relative overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition-all ${
                                        isMine
                                            ? "border-emerald-400/60 text-white font-semibold"
                                            : "border-white/[0.08] text-zinc-200 hover:border-white/20"
                                    }`}
                                >
                                    {showResults && (
                                        <span
                                            className={`absolute inset-y-0 left-0 ${isMine ? "bg-emerald-500/25" : "bg-white/[0.08]"}`}
                                            style={{ width: `${pct}%` }}
                                        />
                                    )}
                                    <span className="relative z-10 flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1.5">
                                            {isMine && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                                            {opt.text}
                                        </span>
                                        {showResults && <span className="text-[11px] font-mono text-zinc-300">{pct}%</span>}
                                    </span>
                                </button>
                            );
                        })}
                        <p className="text-[10px] text-zinc-500 pt-0.5">
                            {pollState.totalVotes || 0} votes {votedOptionId ? "· Voted" : "· Tap an option to vote"}
                        </p>
                    </div>
                ) : null}

                {/* Embedded Quote or Repost Card */}
                {(quotedPost || repostOfPost) && (() => {
                    const embedded = quotedPost || repostOfPost;
                    return (
                        <div
                            onClick={(e) => {
                                e.stopPropagation();
                                router.push(`/post/${embedded.slug || embedded._id}`);
                            }}
                            className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.1] hover:border-white/20 space-y-1 transition-colors"
                        >
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                                <span className="font-semibold text-zinc-200">
                                    @{embedded.author?.username || "creator"}
                                </span>
                                {embedded.title && <span className="truncate text-zinc-500">· {embedded.title}</span>}
                            </div>
                            {embedded.content && (
                                <p className="text-xs text-zinc-300 line-clamp-3">{embedded.content}</p>
                            )}
                        </div>
                    );
                })()}

                {/* Media Render */}
                {media && media.length > 0 ? (
                    <div className="space-y-2 pt-1">
                        {media.map((item, idx) => (
                            <div key={idx} className="rounded-lg overflow-hidden border border-white/[0.06] bg-zinc-950/50 relative">
                                {item.type === "image" ? (
                                    <Image
                                        src={item.url}
                                        alt="Post content"
                                        width={800}
                                        height={450}
                                        unoptimized
                                        className="w-full h-auto object-cover max-h-[420px]"
                                    />
                                ) : item.type === "video" ? (
                                    <video src={item.url} controls className="w-full h-auto max-h-[420px]" onClick={(e) => e.stopPropagation()} />
                                ) : item.type === "audio" ? (
                                    <div className="p-3" onClick={(e) => e.stopPropagation()}>
                                        <audio src={item.url} controls className="w-full" />
                                    </div>
                                ) : (
                                    <a
                                        href={safeHref(item.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex items-center gap-3 p-3 hover:bg-white/[0.04] transition-colors"
                                    >
                                        <div className="w-8 h-8 rounded bg-white/[0.06] flex items-center justify-center text-zinc-300">
                                            <Share2 className="w-4 h-4" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-medium text-white truncate">Document</p>
                                            <p className="text-[10px] text-zinc-500">Click to view</p>
                                        </div>
                                    </a>
                                )}
                            </div>
                        ))}
                    </div>
                ) : image && (
                    <div className="rounded-lg overflow-hidden border border-white/[0.06] pt-1 relative">
                        <Image src={image} alt="Post content" width={800} height={400} unoptimized className="w-full h-auto object-cover max-h-[400px]" />
                    </div>
                )}

                {/* Tags */}
                {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {tags.map((tag, i) => (
                            <span
                                key={i}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(`/search?q=${tag}&type=posts`);
                                }}
                                className="text-[10px] font-medium text-zinc-400 bg-white/[0.04] hover:bg-white/[0.08] hover:text-zinc-200 border border-white/[0.06] px-2 py-0.5 rounded transition-colors"
                            >
                                #{tag}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {/* Actions Bar */}
            <div className="flex items-center gap-5 pt-2 border-t border-white/[0.06]">
                <ActionButton
                    icon={<Heart className={`w-3.5 h-3.5 ${isLiked ? "fill-white text-white" : ""}`} />}
                    count={likes}
                    active={isLiked}
                    onClick={handleLike}
                    disabled={liking}
                />
                <ActionButton
                    icon={<MessageCircle className="w-3.5 h-3.5" />}
                    count={comments}
                    onClick={(e) => { e.stopPropagation(); router.push(`/post/${id}`); }}
                />
                <div className="relative">
                    <ActionButton
                        icon={<Repeat2 className="w-3.5 h-3.5" />}
                        count={reposts}
                        onClick={(e) => {
                            e.stopPropagation();
                            setRepostMenuOpen((p) => !p);
                        }}
                    />
                    {repostMenuOpen && (
                        <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute bottom-7 left-0 z-30 w-60 bg-[#18181b] border border-white/15 rounded-xl p-2.5 shadow-2xl space-y-2"
                        >
                            <button
                                type="button"
                                onClick={(e) => handleRepost(e, false)}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-white hover:bg-white/10 flex items-center gap-2"
                            >
                                <Repeat2 className="w-3.5 h-3.5 text-emerald-400" /> Repost now
                            </button>
                            <div className="space-y-1.5 pt-1 border-t border-white/10">
                                <input
                                    type="text"
                                    value={quoteText}
                                    onChange={(e) => setQuoteText(e.target.value)}
                                    placeholder="Add a quote thought..."
                                    className="w-full bg-zinc-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                                />
                                <button
                                    type="button"
                                    disabled={!quoteText.trim()}
                                    onClick={(e) => handleRepost(e, true)}
                                    className="btn-primary w-full !py-1 text-[11px] disabled:opacity-40"
                                >
                                    Publish Quote Post
                                </button>
                            </div>
                        </div>
                    )}
                </div>
                <ActionButton
                    icon={<Share2 className="w-3.5 h-3.5" />}
                    onClick={handleShare}
                />
                <div className="ml-auto">
                    <ActionButton
                        icon={<Bookmark className={`w-3.5 h-3.5 ${isSaved ? "fill-white text-white" : ""}`} />}
                        active={isSaved}
                        onClick={handleSavePost}
                    />
                </div>
            </div>
        </article>
        <ReportModal
            open={reportOpen}
            targetType="post"
            targetId={id}
            onClose={() => setReportOpen(false)}
        />
        {insightsOpen && (
            <CreatorInsightsModal postId={id} onClose={() => setInsightsOpen(false)} />
        )}
        </>
    );
});

const ActionButton = React.memo(function ActionButton({
    icon,
    count,
    active = false,
    onClick,
    disabled
}: {
    icon: React.ReactNode;
    count?: number;
    active?: boolean;
    onClick?: (e: React.MouseEvent) => void;
    disabled?: boolean;
}) {
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className={`flex items-center gap-1.5 text-xs transition-colors py-1 ${
                active
                    ? "text-white font-medium"
                    : "text-zinc-500 hover:text-zinc-200"
            } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
        >
            {icon}
            {count !== undefined && <span className="text-[11px] tabular-nums">{count}</span>}
        </button>
    );
});

export default PostCard;
