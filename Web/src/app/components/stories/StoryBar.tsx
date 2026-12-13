"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { BookmarkPlus, Eye, Heart, Loader2, Pause, Play, Plus, Send, Sparkles, X } from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useToast } from "@/context/ToastContext";
import { safeImageSrc } from "@/lib/media";
import { uploadMediaFile } from "@/lib/mediaUpload";

interface StoryItem {
    _id: string;
    caption?: string;
    backgroundColor?: string;
    privacy?: "public" | "followers" | "close_friends";
    media?: { url?: string; type?: "image" | "video" | "text"; publicId?: string };
    viewsCount?: number;
    reactions?: Array<{ emoji: string; userId: string }>;
    seen?: boolean;
    createdAt?: string;
}

interface StoryRing {
    author: { _id?: string; id?: string; name?: string; username?: string; avatar?: string };
    stories: StoryItem[];
    hasUnseen: boolean;
    isOwn?: boolean;
}

const STORY_BG_COLORS = ["#18181B", "#0F172A", "#4C0519", "#064E3B", "#2E1065", "#451A03"];

export default function StoryBar() {
    const { user, isAuthenticated } = useAuth();
    const { config, isModuleEnabled } = useWorkspace();
    const { toast } = useToast();

    const enabled = isAuthenticated && isModuleEnabled("stories") && config.homeWidgets?.storyBar !== false;
    const [rings, setRings] = useState<StoryRing[]>([]);
    const [composerOpen, setComposerOpen] = useState(false);
    const [viewerRingIdx, setViewerRingIdx] = useState<number | null>(null);
    const [viewerItemIdx, setViewerItemIdx] = useState(0);
    const [paused, setPaused] = useState(false);

    // Composer state
    const [caption, setCaption] = useState("");
    const [bgColor, setBgColor] = useState("#18181B");
    const [privacy, setPrivacy] = useState<"public" | "followers" | "close_friends">("followers");
    const [mediaFile, setMediaFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Viewer actions state
    const [replyText, setReplyText] = useState("");
    const [viewersList, setViewersList] = useState<any[] | null>(null);

    const loadStories = useCallback(async () => {
        if (!enabled) return;
        try {
            const res = await apiClient.get("/stories/feed");
            if (res.data?.success) {
                setRings(Array.isArray(res.data.data) ? res.data.data : []);
            }
        } catch {
            // fail quietly on dashboard
        }
    }, [enabled]);

    useEffect(() => {
        loadStories();
    }, [loadStories]);

    const activeRing = viewerRingIdx !== null ? rings[viewerRingIdx] : null;
    const activeStory = activeRing?.stories?.[viewerItemIdx] || null;

    useEffect(() => {
        if (!activeStory?._id) return;
        apiClient.post(`/stories/${activeStory._id}/view`).catch(() => {});
    }, [activeStory?._id]);

    useEffect(() => {
        if (!activeStory || paused || viewerRingIdx === null) return;
        const timer = setTimeout(() => {
            if (activeRing && viewerItemIdx < activeRing.stories.length - 1) {
                setViewerItemIdx((i) => i + 1);
            } else if (viewerRingIdx < rings.length - 1) {
                setViewerRingIdx(viewerRingIdx + 1);
                setViewerItemIdx(0);
            } else {
                setViewerRingIdx(null);
            }
        }, 5000);
        return () => clearTimeout(timer);
    }, [activeStory, activeRing, viewerItemIdx, viewerRingIdx, rings.length, paused]);

    const handlePublishStory = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!mediaFile && !caption.trim()) {
            toast("Add an image/video or caption text for your story", "error");
            return;
        }
        setUploading(true);
        try {
            let mediaPayload: any = { type: "text", url: "", publicId: "" };
            if (mediaFile) {
                const up = await uploadMediaFile(mediaFile);
                mediaPayload = {
                    url: up.url,
                    type: up.type === "video" ? "video" : "image",
                    publicId: up.publicId || "",
                };
            }
            await apiClient.post("/stories", {
                media: mediaPayload,
                caption: caption.trim(),
                backgroundColor: bgColor,
                privacy,
            });
            setComposerOpen(false);
            setCaption("");
            setMediaFile(null);
            toast("Story shared for 24h!", "success");
            loadStories();
        } catch {
            toast("Failed to publish story", "error");
        } finally {
            setUploading(false);
        }
    };

    const handleReplyStory = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!activeStory?._id || !replyText.trim()) return;
        try {
            await apiClient.post(`/stories/${activeStory._id}/reply`, { content: replyText.trim() });
            setReplyText("");
            toast("Reply sent to DMs!", "success");
        } catch (err: any) {
            toast(err?.response?.data?.message || "Could not send story reply", "error");
        }
    };

    const handleReactStory = async (emoji: string) => {
        if (!activeStory?._id) return;
        try {
            await apiClient.post(`/stories/${activeStory._id}/react`, { emoji });
            toast(`Reacted ${emoji}`, "success");
        } catch {
            toast("Failed to react", "error");
        }
    };

    const handleSaveHighlight = async () => {
        if (!activeStory?._id) return;
        const title = activeStory.caption?.slice(0, 24) || "Highlight";
        try {
            await apiClient.post("/stories/highlights", {
                title,
                storyId: activeStory._id,
            });
            toast("Saved to Profile Highlights!", "success");
        } catch {
            toast("Could not save highlight", "error");
        }
    };

    const loadViewers = async () => {
        if (!activeStory?._id) return;
        setPaused(true);
        try {
            const res = await apiClient.get(`/stories/${activeStory._id}/viewers`);
            setViewersList(res.data?.data?.viewers || []);
        } catch {
            setViewersList([]);
        }
    };

    if (!enabled) return null;

    return (
        <>
            <div className="bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] rounded-xl p-3 flex items-center gap-3 overflow-x-auto custom-scrollbar">
                {/* Own Add Story Ring */}
                <button
                    type="button"
                    onClick={() => setComposerOpen(true)}
                    className="flex flex-col items-center gap-1.5 flex-shrink-0 group"
                >
                    <div className="w-14 h-14 rounded-full p-0.5 border border-dashed border-emerald-400/60 flex items-center justify-center relative bg-zinc-900">
                        {safeImageSrc(user?.avatar, "") ? (
                            <Image
                                src={safeImageSrc(user?.avatar, "")}
                                alt="Your story"
                                width={50}
                                height={50}
                                unoptimized
                                className="w-full h-full rounded-full object-cover opacity-80 group-hover:opacity-100"
                            />
                        ) : (
                            <Sparkles className="w-5 h-5 text-emerald-400" />
                        )}
                        <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center border-2 border-[#111113]">
                            <Plus className="w-3 h-3" />
                        </span>
                    </div>
                    <span className="text-[10px] text-zinc-400 max-w-[58px] truncate">Add Story</span>
                </button>

                {rings.map((ring, rIdx) => {
                    const avatar = safeImageSrc(
                        ring.author?.avatar,
                        `https://api.dicebear.com/7.x/avataaars/svg?seed=${ring.author?.username || "z"}`
                    );
                    return (
                        <button
                            key={ring.author?._id || rIdx}
                            type="button"
                            onClick={() => {
                                setViewerRingIdx(rIdx);
                                setViewerItemIdx(0);
                                setPaused(false);
                                setViewersList(null);
                            }}
                            className="flex flex-col items-center gap-1.5 flex-shrink-0"
                        >
                            <div
                                className={`w-14 h-14 rounded-full p-[2px] ${
                                    ring.hasUnseen
                                        ? "bg-gradient-to-tr from-emerald-400 via-sky-400 to-fuchsia-500"
                                        : "bg-zinc-700"
                                }`}
                            >
                                <div className="w-full h-full rounded-full overflow-hidden bg-zinc-900 border-2 border-[#111113] relative">
                                    <Image src={avatar} alt={ring.author?.username || "story"} fill unoptimized className="object-cover" />
                                </div>
                            </div>
                            <span className="text-[10px] text-zinc-300 max-w-[58px] truncate">
                                {ring.isOwn ? "Your Story" : ring.author?.username || ring.author?.name || "User"}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Add Story Modal */}
            {composerOpen && (
                <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setComposerOpen(false)}>
                    <form
                        onSubmit={handlePublishStory}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-md bg-zinc-900 border border-white/10 rounded-2xl p-5 space-y-4"
                    >
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                            <h3 className="text-sm font-bold text-white">Create 24h Story</h3>
                            <button type="button" onClick={() => setComposerOpen(false)} className="text-zinc-400 hover:text-white">
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div
                            className="h-44 rounded-xl p-4 flex flex-col items-center justify-center text-center border border-white/10 relative overflow-hidden"
                            style={{ backgroundColor: bgColor }}
                        >
                            {mediaFile ? (
                                <p className="text-xs text-emerald-300 font-medium">{mediaFile.name} attached</p>
                            ) : null}
                            <textarea
                                value={caption}
                                onChange={(e) => setCaption(e.target.value)}
                                maxLength={280}
                                placeholder="Write a story update or add a photo/video..."
                                rows={3}
                                className="w-full bg-transparent text-center text-sm font-semibold text-white placeholder-white/50 outline-none resize-none"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                                {STORY_BG_COLORS.map((hex) => (
                                    <button
                                        key={hex}
                                        type="button"
                                        onClick={() => setBgColor(hex)}
                                        className={`w-6 h-6 rounded-full border ${bgColor === hex ? "border-white scale-110" : "border-white/20"}`}
                                        style={{ backgroundColor: hex }}
                                    />
                                ))}
                            </div>
                            <select
                                value={privacy}
                                onChange={(e) => setPrivacy(e.target.value as any)}
                                className="bg-zinc-950 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-zinc-200"
                            >
                                <option value="followers">Followers</option>
                                <option value="close_friends">Close Friends</option>
                                <option value="public">Public</option>
                            </select>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                            <input
                                ref={fileInputRef}
                                type="file"
                                hidden
                                accept="image/*,video/*"
                                onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                            />
                            <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-secondary !py-1.5 !px-3 text-xs">
                                {mediaFile ? "Change Media" : "Attach Media"}
                            </button>
                            <button type="submit" disabled={uploading} className="btn-primary !py-1.5 !px-5 text-xs flex items-center gap-1.5">
                                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Share Story"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Fullscreen Story Viewer */}
            {activeRing && activeStory && (
                <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-2 sm:p-4">
                    <div
                        className="relative w-full max-w-md h-[88vh] rounded-2xl overflow-hidden border border-white/15 flex flex-col justify-between"
                        style={{ backgroundColor: activeStory.backgroundColor || "#18181B" }}
                    >
                        {activeStory.media?.url && activeStory.media.type === "video" ? (
                            <video src={activeStory.media.url} autoPlay playsInline controls className="absolute inset-0 w-full h-full object-cover" />
                        ) : activeStory.media?.url ? (
                            <Image src={activeStory.media.url} alt="Story" fill unoptimized className="object-cover" />
                        ) : null}

                        <div className="relative z-20 p-3 space-y-2 bg-gradient-to-b from-black/70 to-transparent">
                            <div className="flex gap-1">
                                {activeRing.stories.map((s, idx) => (
                                    <div key={s._id} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
                                        <div
                                            className={`h-full bg-white transition-all ${idx <= viewerItemIdx ? "w-full" : "w-0"}`}
                                        />
                                    </div>
                                ))}
                            </div>
                            <div className="flex items-center justify-between text-white">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold">@{activeRing.author?.username || "creator"}</span>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/15">{activeStory.privacy}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {activeRing.isOwn && (
                                        <>
                                            <button type="button" onClick={loadViewers} title="Viewers" className="p-1.5 rounded-full bg-black/40 text-xs flex items-center gap-1">
                                                <Eye className="w-3.5 h-3.5" /> {activeStory.viewsCount || 0}
                                            </button>
                                            <button type="button" onClick={handleSaveHighlight} title="Save to Highlights" className="p-1.5 rounded-full bg-black/40">
                                                <BookmarkPlus className="w-3.5 h-3.5" />
                                            </button>
                                        </>
                                    )}
                                    <button type="button" onClick={() => setPaused((p) => !p)} className="p-1.5 rounded-full bg-black/40">
                                        {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                                    </button>
                                    <button type="button" onClick={() => setViewerRingIdx(null)} className="p-1.5 rounded-full bg-black/40">
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Tap Zones */}
                        <div className="relative z-10 flex-1 flex items-center justify-center p-6 text-center">
                            <button
                                type="button"
                                aria-label="Previous story"
                                onClick={() => {
                                    if (viewerItemIdx > 0) setViewerItemIdx((i) => i - 1);
                                    else if (viewerRingIdx !== null && viewerRingIdx > 0) {
                                        setViewerRingIdx(viewerRingIdx - 1);
                                        setViewerItemIdx(0);
                                    }
                                }}
                                className="absolute inset-y-0 left-0 w-1/3"
                            />
                            <button
                                type="button"
                                aria-label="Next story"
                                onClick={() => {
                                    if (viewerItemIdx < activeRing.stories.length - 1) setViewerItemIdx((i) => i + 1);
                                    else if (viewerRingIdx !== null && viewerRingIdx < rings.length - 1) {
                                        setViewerRingIdx(viewerRingIdx + 1);
                                        setViewerItemIdx(0);
                                    } else setViewerRingIdx(null);
                                }}
                                className="absolute inset-y-0 right-0 w-1/3"
                            />
                            {activeStory.caption && (
                                <p className="relative z-20 px-4 py-2 rounded-xl bg-black/45 backdrop-blur-sm text-white text-sm font-medium max-w-xs">
                                    {activeStory.caption}
                                </p>
                            )}
                        </div>

                        {viewersList && (
                            <div className="relative z-30 mx-3 mb-2 p-3 rounded-xl bg-zinc-900/95 border border-white/15 max-h-40 overflow-y-auto space-y-1.5">
                                <div className="flex justify-between items-center text-[11px] font-semibold text-zinc-300">
                                    <span>Viewers ({viewersList.length})</span>
                                    <button type="button" onClick={() => { setViewersList(null); setPaused(false); }} className="text-zinc-400">Close</button>
                                </div>
                                {viewersList.map((v: any, idx: number) => (
                                    <p key={idx} className="text-xs text-zinc-200">@{v.username || v.name || v._id}</p>
                                ))}
                            </div>
                        )}

                        {!activeRing.isOwn && (
                            <form onSubmit={handleReplyStory} className="relative z-20 p-3 bg-gradient-to-t from-black/85 to-transparent flex items-center gap-2">
                                <input
                                    type="text"
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    onFocus={() => setPaused(true)}
                                    onBlur={() => setPaused(false)}
                                    placeholder="Reply to story (sends DM)..."
                                    className="flex-1 bg-white/10 border border-white/20 rounded-full px-3.5 py-2 text-xs text-white placeholder-white/60 outline-none"
                                />
                                <button type="button" onClick={() => handleReactStory("❤️")} className="p-2 rounded-full bg-white/10 text-rose-400">
                                    <Heart className="w-4 h-4" />
                                </button>
                                <button type="submit" disabled={!replyText.trim()} className="p-2 rounded-full bg-emerald-500 text-zinc-950 disabled:opacity-40">
                                    <Send className="w-3.5 h-3.5" />
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}
