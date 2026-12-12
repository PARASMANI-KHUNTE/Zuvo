"use client";
import React, { useState } from "react";
import { motion } from "framer-motion";
import { Heart, MessageCircle, Send, Loader2, Flag, Edit3, Trash2, Check, X } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { usePosts } from "@/hooks/usePosts";
import apiClient from "@/lib/api";
import { useToast } from "@/context/ToastContext";
import { safeImageSrc } from "@/lib/media";
import { safeFormatDistance } from "@/lib/date";

interface CommentItemProps {
    comment: any;
    postId: string;
    currentUser: any;
    depth?: number;
    onReport?: (commentId: string) => void;
    onDelete?: (commentId: string) => void;
    onUpdate?: (commentId: string, content: string) => void;
}

const CommentThread = React.memo(function CommentThread({
    comment,
    postId,
    currentUser,
    depth = 0,
    onReport,
    onDelete,
    onUpdate,
}: CommentItemProps) {
    const { fetchReplies, addComment } = usePosts();
    const { toast } = useToast();
    const [replies, setReplies] = useState<any[]>([]);
    const [loadingReplies, setLoadingReplies] = useState(false);
    const [showReplies, setShowReplies] = useState(false);
    const [isReplying, setIsReplying] = useState(false);
    const [replyText, setReplyText] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [editing, setEditing] = useState(false);
    const [editText, setEditText] = useState(comment.content || "");
    const [savingEdit, setSavingEdit] = useState(false);

    const [likes, setLikes] = useState(comment.likesCount || 0);
    const [isLiked, setIsLiked] = useState(false);
    const [liking, setLiking] = useState(false);

    const commentAuthorId =
        comment.user?._id || comment.user?.id || (typeof comment.user === "string" ? comment.user : "");
    const currentUserId = currentUser?._id || currentUser?.id;
    const isCommentOwner = Boolean(
        currentUserId && commentAuthorId && String(currentUserId) === String(commentAuthorId)
    );

    const fallbackAvatar = (seed: string) =>
        `https://api.dicebear.com/7.x/avataaars/svg?seed=${seed}`;

    const handleSaveEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editText.trim() || savingEdit) return;
        setSavingEdit(true);
        try {
            await apiClient.put(`/interactions/comments/${comment._id}`, {
                content: editText.trim(),
            });
            onUpdate?.(comment._id, editText.trim());
            setEditing(false);
            toast("Comment updated", "success");
        } catch {
            toast("Could not update comment", "error");
        } finally {
            setSavingEdit(false);
        }
    };

    const handleDeleteComment = async () => {
        try {
            await apiClient.delete(`/interactions/comments/${comment._id}`);
            onDelete?.(comment._id);
            toast("Comment deleted", "info");
        } catch {
            toast("Could not delete comment", "error");
        }
    };

    const handleLoadReplies = async () => {
        if (!showReplies && replies.length === 0) {
            setLoadingReplies(true);
            const data = await fetchReplies(comment._id);
            setReplies(data);
            setLoadingReplies(false);
        }
        setShowReplies(!showReplies);
    };

    const handleReplySubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!replyText.trim() || submitting) return;

        setSubmitting(true);
        const newReply = await addComment(postId, replyText, comment._id);
        if (newReply) {
            const dicebearAvatar = fallbackAvatar(currentUser?.username || "me");
            const enriched = {
                ...newReply,
                user: {
                    name: currentUser?.name,
                    username: currentUser?.username,
                    avatar: currentUser?.avatar || dicebearAvatar,
                },
                createdAt: new Date().toISOString(),
            };
            setReplies([...replies, enriched]);
            setReplyText("");
            setIsReplying(false);
            if (!showReplies) setShowReplies(true);
        }
        setSubmitting(false);
    };

    const handleLike = async () => {
        if (liking) return;
        setLiking(true);

        const wasLiked = isLiked;
        setIsLiked(!wasLiked);
        setLikes((c: number) => (wasLiked ? c - 1 : c + 1));

        try {
            await apiClient.post("/interactions/comments/like", {
                commentId: comment._id,
                action: wasLiked ? "unlike" : "like",
            });
        } catch {
            setIsLiked(wasLiked);
            setLikes((c: number) => (wasLiked ? c + 1 : c - 1));
        } finally {
            setLiking(false);
        }
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] p-3.5 rounded-xl space-y-2.5 ${depth > 0 ? "ml-6 sm:ml-8 relative before:absolute before:-left-4 before:top-0 before:bottom-0 before:w-px before:bg-white/[0.08]" : ""}`}
        >
            <div className="flex items-center justify-between">
                <Link
                    href={`/profile/${comment.user?.username}`}
                    className="flex items-center gap-2.5 hover:opacity-80 transition-opacity"
                >
                    <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-800 border border-white/10 relative">
                        <Image
                            src={safeImageSrc(
                                comment.user?.avatar,
                                fallbackAvatar(comment.user?.username || "commenter")
                            )}
                            alt={comment.user?.name || "User"}
                            fill
                            unoptimized
                            className="object-cover"
                        />
                    </div>
                    <div>
                        <span className="font-medium text-xs text-zinc-200">{comment.user?.name}</span>
                        <span className="text-[11px] text-zinc-500 ml-2">
                            @{comment.user?.username} · {safeFormatDistance(comment.createdAt)}
                        </span>
                    </div>
                </Link>
                <div className="flex items-center gap-1.5">
                    {isCommentOwner ? (
                        <>
                            <button
                                type="button"
                                onClick={() => {
                                    setEditText(comment.content || "");
                                    setEditing((v) => !v);
                                }}
                                title="Edit comment"
                                aria-label="Edit comment"
                                className="p-1 text-zinc-500 hover:text-zinc-200 rounded"
                            >
                                <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteComment}
                                title="Delete comment"
                                aria-label="Delete comment"
                                className="p-1 text-zinc-500 hover:text-rose-400 rounded"
                            >
                                <Trash2 className="w-3 h-3" />
                            </button>
                        </>
                    ) : onReport ? (
                        <button
                            type="button"
                            onClick={() => onReport(comment._id)}
                            title="Report comment"
                            aria-label="Report comment"
                            className="p-1 text-zinc-500 hover:text-amber-400 rounded"
                        >
                            <Flag className="w-3 h-3" />
                        </button>
                    ) : null}
                </div>
            </div>

            {editing ? (
                <form onSubmit={handleSaveEdit} className="pl-8 flex items-center gap-2">
                    <input
                        type="text"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="flex-1 bg-white/[0.04] border border-white/[0.12] rounded-lg px-2.5 py-1 text-xs text-white outline-none"
                    />
                    <button type="submit" disabled={savingEdit || !editText.trim()} className="p-1 text-emerald-400 hover:text-emerald-300" aria-label="Save edit">
                        <Check className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => setEditing(false)} className="p-1 text-zinc-400 hover:text-white" aria-label="Cancel edit">
                        <X className="w-3.5 h-3.5" />
                    </button>
                </form>
            ) : (
                <p className="text-zinc-300 text-xs leading-relaxed pl-8">
                    {comment.content}
                    {comment.isEdited && <span className="text-[10px] text-zinc-500 ml-1.5">(edited)</span>}
                </p>
            )}

            <div className="flex items-center gap-4 pl-8 pt-0.5">
                <button
                    type="button"
                    onClick={handleLike}
                    disabled={liking}
                    className={`flex items-center gap-1.5 text-xs transition-colors ${isLiked ? "text-white font-medium" : "text-zinc-500 hover:text-zinc-200"}`}
                >
                    <Heart className={`w-3 h-3 ${isLiked ? "fill-white text-white" : ""}`} />
                    {likes > 0 && <span className="tabular-nums">{likes}</span>}
                </button>
                <button
                    type="button"
                    onClick={() => setIsReplying(!isReplying)}
                    className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                    <MessageCircle className="w-3 h-3" /> Reply
                </button>
            </div>

            {isReplying && (
                <form onSubmit={handleReplySubmit} className="ml-8 mt-2 flex items-center gap-2">
                    <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`Replying to @${comment.user?.username}...`}
                        disabled={submitting}
                        autoFocus
                        className="flex-1 bg-white/[0.04] border border-white/[0.08] rounded-lg py-1.5 px-2.5 text-white text-xs outline-none focus:border-white/30"
                    />
                    <button
                        type="submit"
                        disabled={!replyText.trim() || submitting}
                        aria-label="Send reply"
                        className="btn-primary !text-xs !py-1 !px-2.5 disabled:opacity-40"
                    >
                        {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    </button>
                </form>
            )}

            {depth < 3 && (
                <div className="pl-11 pt-2">
                    <button
                        type="button"
                        onClick={handleLoadReplies}
                        className="text-xs text-primary/80 font-semibold hover:text-primary transition-colors flex items-center gap-2"
                    >
                        {loadingReplies && <Loader2 className="w-3 h-3 animate-spin" />}
                        {showReplies ? "Hide replies" : "View replies"}
                    </button>

                    {showReplies && replies.length > 0 && (
                        <div className="mt-4 space-y-4">
                            {replies.map((reply) => (
                                <CommentThread
                                    key={reply._id}
                                    comment={reply}
                                    postId={postId}
                                    currentUser={currentUser}
                                    depth={depth + 1}
                                    onReport={onReport}
                                    onDelete={(replyId) => setReplies((prev) => prev.filter((r) => r._id !== replyId))}
                                    onUpdate={(replyId, nextContent) =>
                                        setReplies((prev) =>
                                            prev.map((r) =>
                                                r._id === replyId ? { ...r, content: nextContent, isEdited: true } : r
                                            )
                                        )
                                    }
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}
        </motion.div>
    );
});

export default CommentThread;
