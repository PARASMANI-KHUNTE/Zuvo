"use client";
import React, { useState, useRef } from "react";
import { Image as ImageIcon, Loader2, X, Plus, Sparkles, Eye, BarChart2, MessageSquarePlus, FileText, Zap, Building2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import apiClient from "@/lib/api";
import { useActingOrg } from "@/hooks/useActingOrg";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import Image from "next/image";
import { safeImageSrc } from "@/lib/media";
import { uploadMediaFile } from "@/lib/mediaUpload";

interface CreatePostProps {
    onSuccess?: () => void;
    initialExpanded?: boolean;
    onCancel?: () => void;
    compactHeader?: boolean;
    communityId?: string;
    communityFlairs?: string[];
}

const SUGGESTED_TAGS = ["tech", "engineering", "ai", "design", "thoughts", "code"];

export default function CreatePost({ onSuccess, initialExpanded = false, onCancel, compactHeader = false, communityId, communityFlairs = [] }: CreatePostProps) {
    const { user } = useAuth();
    const { toast } = useToast();
    const actingOrg = useActingOrg();
    const [isExpanded, setIsExpanded] = useState(initialExpanded);
    const [postType, setPostType] = useState<"micro" | "thread" | "poll" | "article">("micro");
    const [postFlair, setPostFlair] = useState("");
    const [title, setTitle] = useState("");
    const [content, setContent] = useState("");
    const [threadItems, setThreadItems] = useState<string[]>([""]);
    const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
    const [pollDurationHours, setPollDurationHours] = useState<number>(24);
    const [tags, setTags] = useState<string[]>([]);
    const [tagInput, setTagInput] = useState("");
    const [image, setImage] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [aiBusy, setAiBusy] = useState(false);
    const [previewMode, setPreviewMode] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleAddTag = (e: React.KeyboardEvent) => {
        if (e.key === "Enter" && tagInput.trim()) {
            e.preventDefault();
            const cleanTag = tagInput.trim().toLowerCase().replace(/^#/, "");
            if (cleanTag && !tags.includes(cleanTag)) {
                setTags([...tags, cleanTag]);
            }
            setTagInput("");
        }
    };

    const toggleTag = (tag: string) => {
        if (tags.includes(tag)) {
            setTags(tags.filter(t => t !== tag));
        } else {
            setTags([...tags, tag]);
        }
    };

    const removeTag = (tagToRemove: string) => {
        setTags(tags.filter(t => t !== tagToRemove));
    };

    const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setImage(file);
            const reader = new FileReader();
            reader.onloadend = () => {
                setImagePreview(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleAiAssist = async (mode: "rewrite" | "titles" | "tags") => {
        if (!content.trim() && !title.trim()) return;
        setAiBusy(true);
        try {
            const res = await apiClient.post("/blogs/ai/assist", {
                mode,
                prompt: title,
                content: content || title
            });
            const data = res.data?.data;
            if (mode === "rewrite" && data?.text) {
                setContent(data.text);
            } else if (mode === "titles" && data?.text) {
                const firstLine = String(data.text).split("\n").map((s: string) => s.replace(/^[-*\d.\s]+/, "").trim()).find(Boolean);
                if (firstLine) setTitle(firstLine);
            } else if (mode === "tags" && Array.isArray(data?.tags) && data.tags.length > 0) {
                setTags(prev => Array.from(new Set([...prev, ...data.tags.map((t: string) => t.toLowerCase())])));
            }
        } catch {
            setError("AI assist unavailable right now.");
        } finally {
            setAiBusy(false);
        }
    };

    const canSubmit = () => {
        if (postType === "article") return Boolean(title.trim() && content.trim());
        if (postType === "poll") {
            const validOpts = pollOptions.filter((o) => o.trim().length > 0);
            return Boolean(content.trim() && validOpts.length >= 2);
        }
        return Boolean(content.trim());
    };

    const submitWithStatus = async (status: "published" | "draft") => {
        if (!canSubmit()) return;

        setLoading(true);
        setError(null);

        try {
            let mediaArray = [];

            if (image) {
                const uploaded = await uploadMediaFile(image);
                mediaArray.push({ url: uploaded.url, type: uploaded.type, publicId: uploaded.publicId });
            }

            const payload: any = {
                postType,
                title: postType === "article" ? title.trim() : title.trim(),
                content: content.trim(),
                tags,
                media: mediaArray,
                image: mediaArray[0]?.url || "no-photo.jpg",
                status,
                ...(communityId ? { communityId } : {}),
                ...(communityId && postFlair ? { postFlair } : {}),
            };

            if (postType === "thread") {
                const validParts = threadItems.map((t) => t.trim()).filter(Boolean);
                if (validParts.length > 0) {
                    payload.threadItems = validParts.map((text) => ({ content: text, tags }));
                }
            }

            if (postType === "poll") {
                payload.poll = {
                    question: content.trim(),
                    options: pollOptions
                        .map((o) => o.trim())
                        .filter(Boolean)
                        .slice(0, 4)
                        .map((text, idx) => ({ id: `opt_${idx + 1}`, text })),
                    durationHours: pollDurationHours,
                };
            }

            await apiClient.post("/blogs", payload);

            setTitle("");
            setContent("");
            setThreadItems([""]);
            setPollOptions(["", ""]);
            setTags([]);
            setImage(null);
            setImagePreview(null);
            setPreviewMode(false);
            if (!initialExpanded) {
                setIsExpanded(false);
            }
            if (status === "published") {
                window.dispatchEvent(new CustomEvent("zuvo:post-created"));
                toast("Post published!", "success");
            } else {
                toast("Saved to your drafts.", "info");
            }
            if (onSuccess) onSuccess();
        } catch (err: any) {
            setError(err.response?.data?.message || "Failed to create post.");
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await submitWithStatus("published");
    };

    const userAvatar = safeImageSrc(
        actingOrg.orgId && actingOrg.logo ? actingOrg.logo : user?.avatar,
        "https://api.dicebear.com/7.x/avataaars/svg?seed=me"
    );

    const cardClass = compactHeader
        ? "p-1"
        : `bg-[#111113]/80 backdrop-blur-xl border rounded-xl p-4 transition-all ${actingOrg.orgId ? "border-sky-500/35 hover:border-sky-400/50" : "border-white/[0.08] hover:border-white/[0.14]"}`;

    return (
        <div className={cardClass}>
            {!isExpanded ? (
                <div onClick={() => setIsExpanded(true)} className="flex items-center gap-3 cursor-text">
                    <div className={`w-8 h-8 rounded-full bg-zinc-800 border flex-shrink-0 overflow-hidden relative flex items-center justify-center ${actingOrg.orgId ? "border-sky-400/60" : "border-white/10"}`}>
                        {actingOrg.orgId && !actingOrg.logo ? (
                            <Building2 className="w-4 h-4 text-sky-300" />
                        ) : (
                            <Image src={userAvatar} alt="user" fill unoptimized className="object-cover" />
                        )}
                    </div>
                    <div className="w-full bg-zinc-900/60 border border-white/[0.06] rounded-lg px-4 py-2 text-zinc-400 text-xs hover:border-white/[0.12] transition-colors">
                        {actingOrg.orgId
                            ? `Post an update as ${actingOrg.orgName}...`
                            : "Share an update, insight, or note..."}
                    </div>
                </div>
            ) : (
                <form onSubmit={handleSubmit} className="space-y-3.5 pt-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap px-0.5">
                        <div className="flex items-center gap-2">
                            <div className={`w-5 h-5 rounded-full overflow-hidden bg-zinc-800 border relative flex items-center justify-center ${actingOrg.orgId ? "border-sky-400/60" : "border-white/10"}`}>
                                {actingOrg.orgId && !actingOrg.logo ? (
                                    <Building2 className="w-3 h-3 text-sky-300" />
                                ) : (
                                    <Image src={userAvatar} alt="avatar" fill unoptimized className="object-cover" />
                                )}
                            </div>
                            <span className={`text-xs font-medium ${actingOrg.orgId ? "text-sky-300" : "text-zinc-400"}`}>
                                {actingOrg.orgId ? `${actingOrg.orgName} (Organization)` : user?.name}
                            </span>
                            {communityId && communityFlairs.length > 0 && (
                                <select
                                    value={postFlair}
                                    onChange={(e) => setPostFlair(e.target.value)}
                                    className="px-2 py-0.5 rounded bg-zinc-900 border border-white/[0.1] text-[10px] text-zinc-300"
                                >
                                    <option value="">No flair</option>
                                    {communityFlairs.map((f) => (
                                        <option key={f} value={f}>{f}</option>
                                    ))}
                                </select>
                            )}
                        </div>
                        <div className="flex items-center gap-1 bg-zinc-900/80 border border-white/[0.08] rounded-lg p-0.5">
                            {([
                                { id: "micro", label: "Post", icon: Zap },
                                { id: "thread", label: "Thread", icon: MessageSquarePlus },
                                { id: "poll", label: "Poll", icon: BarChart2 },
                                { id: "article", label: "Article", icon: FileText },
                            ] as const).map((m) => {
                                const Icon = m.icon;
                                const active = postType === m.id;
                                return (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => setPostType(m.id)}
                                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                                            active ? "bg-white text-zinc-950" : "text-zinc-400 hover:text-zinc-200"
                                        }`}
                                    >
                                        <Icon className="w-3 h-3" /> {m.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {postType === "article" && (
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="Article Title (required)"
                            required
                            className="w-full bg-transparent border-none outline-none text-base font-semibold placeholder:text-zinc-600 text-white"
                        />
                    )}

                    {previewMode ? (
                        <div className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] text-xs text-zinc-200 whitespace-pre-wrap min-h-[72px]">
                            {content || "Nothing to preview yet."}
                        </div>
                    ) : (
                        <textarea
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            placeholder={
                                postType === "poll"
                                    ? "Ask a poll question..."
                                    : postType === "thread"
                                    ? "Start your thread (Part 1)..."
                                    : postType === "article"
                                    ? "Write your story in Markdown..."
                                    : "What's happening?"
                            }
                            required
                            rows={postType === "article" ? 4 : 3}
                            className="w-full bg-transparent border-none outline-none text-zinc-300 placeholder:text-zinc-600 resize-none text-xs leading-relaxed"
                        />
                    )}

                    {postType === "thread" && (
                        <div className="space-y-2 pl-3 border-l-2 border-white/15">
                            {threadItems.map((itemText, idx) => (
                                <div key={idx} className="flex items-start gap-2">
                                    <span className="text-[10px] font-mono text-zinc-500 pt-2">#{idx + 2}</span>
                                    <textarea
                                        value={itemText}
                                        onChange={(e) =>
                                            setThreadItems((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                                        }
                                        placeholder={`Add post #${idx + 2} to thread...`}
                                        rows={2}
                                        className="flex-1 bg-white/[0.03] border border-white/[0.08] rounded-lg p-2 text-xs text-zinc-200 placeholder:text-zinc-600 outline-none resize-none"
                                    />
                                    {threadItems.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() => setThreadItems((prev) => prev.filter((_, i) => i !== idx))}
                                            className="p-1 text-zinc-500 hover:text-rose-400"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            ))}
                            {threadItems.length < 8 && (
                                <button
                                    type="button"
                                    onClick={() => setThreadItems((prev) => [...prev, ""])}
                                    className="text-[11px] font-medium text-emerald-400 hover:underline flex items-center gap-1"
                                >
                                    <Plus className="w-3 h-3" /> Add another post
                                </button>
                            )}
                        </div>
                    )}

                    {postType === "poll" && (
                        <div className="space-y-2 p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                            {pollOptions.map((opt, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                    <input
                                        type="text"
                                        maxLength={100}
                                        value={opt}
                                        onChange={(e) =>
                                            setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                                        }
                                        placeholder={`Choice ${idx + 1}${idx < 2 ? " (required)" : " (optional)"}`}
                                        className="flex-1 bg-zinc-950/60 border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-zinc-600 outline-none"
                                    />
                                    {pollOptions.length > 2 && (
                                        <button
                                            type="button"
                                            onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                                            className="p-1 text-zinc-500 hover:text-rose-400"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            ))}
                            <div className="flex items-center justify-between pt-1">
                                {pollOptions.length < 4 ? (
                                    <button
                                        type="button"
                                        onClick={() => setPollOptions((prev) => [...prev, ""])}
                                        className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1"
                                    >
                                        <Plus className="w-3 h-3" /> Add choice
                                    </button>
                                ) : <span />}
                                <select
                                    value={pollDurationHours}
                                    onChange={(e) => setPollDurationHours(Number(e.target.value))}
                                    className="bg-zinc-950 border border-white/[0.1] rounded-md px-2 py-1 text-[11px] text-zinc-300 outline-none"
                                >
                                    <option value={24}>1 Day</option>
                                    <option value={72}>3 Days</option>
                                    <option value={168}>7 Days</option>
                                </select>
                            </div>
                        </div>
                    )}

                    {imagePreview && (
                        <div className="relative rounded-lg overflow-hidden border border-white/[0.08] aspect-video group bg-zinc-950 flex items-center justify-center max-h-[300px]">
                            {image?.type.startsWith("image/") ? (
                                <Image src={imagePreview} alt="Preview" fill unoptimized className="object-cover" />
                            ) : image?.type.startsWith("video/") ? (
                                <video src={imagePreview} className="w-full h-full object-cover" controls />
                            ) : image?.type.startsWith("audio/") ? (
                                <audio src={imagePreview} className="w-full" controls />
                            ) : (
                                <span className="text-zinc-400 text-xs font-mono p-4">{image?.name}</span>
                            )}
                            <button
                                type="button"
                                onClick={() => { setImage(null); setImagePreview(null); }}
                                className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black/80 rounded-full text-zinc-300 hover:text-white transition-all z-10"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}

                    {/* Tags */}
                    <div className="space-y-2 pt-1 border-t border-white/[0.06]">
                        <div className="flex flex-wrap gap-1.5 items-center">
                            <AnimatePresence>
                                {tags.map(tag => (
                                    <motion.span
                                        initial={{ opacity: 0, scale: 0.9 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.9 }}
                                        key={tag}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium bg-zinc-800/80 text-zinc-200 border border-white/[0.08] px-2 py-0.5 rounded-md"
                                    >
                                        #{tag}
                                        <button type="button" onClick={() => removeTag(tag)} className="text-zinc-500 hover:text-zinc-200">
                                            <X className="w-3 h-3" />
                                        </button>
                                    </motion.span>
                                ))}
                            </AnimatePresence>
                            <input
                                type="text"
                                value={tagInput}
                                onChange={(e) => setTagInput(e.target.value)}
                                onKeyDown={handleAddTag}
                                placeholder="Add tag (Enter)..."
                                className="bg-transparent border-none outline-none text-[11px] text-zinc-300 placeholder:text-zinc-600 min-w-[100px]"
                            />
                        </div>

                        <div className="flex flex-wrap gap-1.5 items-center text-[11px] text-zinc-500">
                            <span>Suggestions:</span>
                            {SUGGESTED_TAGS.map(tag => (
                                <button
                                    key={tag}
                                    type="button"
                                    onClick={() => toggleTag(tag)}
                                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                                        tags.includes(tag)
                                            ? "bg-white text-zinc-950"
                                            : "bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400"
                                    }`}
                                >
                                    #{tag}
                                </button>
                            ))}
                        </div>
                    </div>

                    {error && <p className="text-rose-400 text-xs">{error}</p>}

                    <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                            <input type="file" hidden ref={fileInputRef} onChange={handleImageSelect} accept="image/*,video/*,audio/*,.pdf,.doc,.docx" />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="p-1.5 rounded-md hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-200 transition-colors flex items-center gap-1 text-xs"
                            >
                                <ImageIcon className="w-4 h-4" />
                                <span className="text-[11px]">Media</span>
                            </button>
                            <button
                                type="button"
                                disabled={aiBusy}
                                onClick={() => handleAiAssist("rewrite")}
                                className="p-1.5 rounded-md hover:bg-white/[0.06] text-emerald-400 transition-colors flex items-center gap-1 text-[11px]"
                            >
                                <Sparkles className="w-3.5 h-3.5" /> AI Rewrite
                            </button>
                            <button
                                type="button"
                                disabled={aiBusy}
                                onClick={() => handleAiAssist("tags")}
                                className="p-1.5 rounded-md hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-200 transition-colors text-[11px]"
                            >
                                AI Tags
                            </button>
                            <button
                                type="button"
                                onClick={() => setPreviewMode(p => !p)}
                                className="p-1.5 rounded-md hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-200 transition-colors flex items-center gap-1 text-[11px]"
                            >
                                <Eye className="w-3.5 h-3.5" /> {previewMode ? "Edit" : "Preview"}
                            </button>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setImage(null);
                                    setImagePreview(null);
                                    if (onCancel) {
                                        onCancel();
                                    } else {
                                        setIsExpanded(false);
                                    }
                                }}
                                className="text-zinc-400 hover:text-zinc-200 text-xs px-2.5 py-1 rounded transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={loading || !canSubmit()}
                                onClick={() => submitWithStatus("draft")}
                                className="btn-secondary !text-xs !py-1.5 !px-3 disabled:opacity-40"
                            >
                                Save Draft
                            </button>
                            <button
                                type="submit"
                                disabled={loading || !canSubmit()}
                                className="btn-primary !text-xs !py-1.5 !px-4 disabled:opacity-40"
                            >
                                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Publish"}
                            </button>
                        </div>
                    </div>
                </form>
            )}
        </div>
    );
}
