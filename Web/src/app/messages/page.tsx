"use client";
import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
    Search, Send, Image as ImageIcon, Phone, Video, MoreVertical, CheckCheck,
    Loader2, Clock, Users, Sparkles, X, User, VolumeX, Ban, Palette, Reply, Mic, Square, Timer, Flame
} from "lucide-react";
import { useChat, Message } from "@/hooks/useChat";
import { useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useCall } from "@/context/CallContext";
import { useRouter, useSearchParams } from "next/navigation";
import apiClient from "@/lib/api";
import { useDebouncedCallback } from "@/hooks/useDebouncedCallback";
import { useToast } from "@/context/ToastContext";
import { safeImageSrc, safeHref } from "@/lib/media";
import { uploadMediaFile } from "@/lib/mediaUpload";
import { safeFormatDate } from "@/lib/date";
import { CHAT_QUICK_REACTIONS, ChatTheme, resolveChatTheme } from "@/lib/chatThemes";
import ChatThemeModal from "@/app/components/chat/ChatThemeModal";
import VoiceNotePlayer from "@/app/components/chat/VoiceNotePlayer";
import NotesStrip from "@/app/components/chat/NotesStrip";

import { Suspense } from "react";
import ModuleGuard from "@/app/components/ModuleGuard";

function MessagesContent() {
    const { user } = useAuth();
    const { startCall } = useCall();
    const { isModuleEnabled } = useWorkspace();
    const callsEnabled = isModuleEnabled("calls");
    const voiceNotesEnabled = isModuleEnabled("voice_notes");
    const router = useRouter();
    const searchParams = useSearchParams();
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [messageInput, setMessageInput] = useState("");
    const [chatQuery, setChatQuery] = useState("");
    const [uploadingImage, setUploadingImage] = useState(false);
    const [smartReplies, setSmartReplies] = useState<string[]>([]);
    const [showGroupModal, setShowGroupModal] = useState(false);
    const [groupName, setGroupName] = useState("");
    const [memberSearchQuery, setMemberSearchQuery] = useState("");
    const [memberResults, setMemberResults] = useState<any[]>([]);
    const [searchingMembers, setSearchingMembers] = useState(false);
    const [selectedMembers, setSelectedMembers] = useState<any[]>([]);
    const [showChatMenu, setShowChatMenu] = useState(false);
    const [showThemeModal, setShowThemeModal] = useState(false);
    const [savingTheme, setSavingTheme] = useState(false);
    const [replyingTo, setReplyingTo] = useState<Message | null>(null);
    const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);
    const [nextViewOnce, setNextViewOnce] = useState(false);
    const [viewOnceReveal, setViewOnceReveal] = useState<{ url: string; content?: string } | null>(null);
    const [isRecording, setIsRecording] = useState(false);
    const [recordSec, setRecordSec] = useState(0);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const recordDurationRef = useRef(0);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const handledConvParamRef = useRef<string | null>(null);
    const { toast } = useToast();

    useEffect(() => {
        if (!showGroupModal) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setShowGroupModal(false);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [showGroupModal]);

    const {
        messages,
        conversations,
        loading,
        isTyping,
        sendMessage,
        sendTyping,
        updateChatTheme,
        toggleReaction,
        updateEphemeralMode,
        consumeViewOnce,
        refreshConversations
    } = useChat(selectedId || undefined);

    const activeChat = conversations.find(c => c._id === selectedId);
    const activeTheme = resolveChatTheme(activeChat?.theme);

    useEffect(() => {
        const convParam = searchParams.get("conv");
        if (convParam && handledConvParamRef.current !== convParam && conversations.some((c) => c._id === convParam)) {
            handledConvParamRef.current = convParam;
            setSelectedId(convParam);
            return;
        }
        if (conversations.length > 0 && !selectedId) {
            setSelectedId(conversations[0]._id);
        }
    }, [conversations, selectedId, searchParams]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, isTyping]);

    const handleFetchSmartReplies = async () => {
        if (!selectedId) return;
        try {
            const res = await apiClient.get(`/chat/messages/${selectedId}/smart-replies`);
            setSmartReplies(res.data?.data?.replies || []);
        } catch {
            // silent fallback
        }
    };

    useEffect(() => {
        if (!showGroupModal) return;
        const q = memberSearchQuery.trim();
        if (q.length < 2) {
            setMemberResults([]);
            return;
        }
        const timer = setTimeout(async () => {
            setSearchingMembers(true);
            try {
                const res = await apiClient.get(`/search?q=${encodeURIComponent(q)}&type=users&limit=8`);
                const list = res.data?.data?.users || [];
                const myId = user?.id || user?._id;
                setMemberResults(list.filter((u: any) => String(u.id || u._id) !== String(myId)));
            } catch {
                setMemberResults([]);
            } finally {
                setSearchingMembers(false);
            }
        }, 250);
        return () => clearTimeout(timer);
    }, [showGroupModal, memberSearchQuery, user?.id, user?._id]);

    const handleCreateGroup = async (e: React.FormEvent) => {
        e.preventDefault();
        const ids = selectedMembers.map(m => String(m.id || m._id)).filter(Boolean);
        if (!groupName.trim() || ids.length < 2) {
            toast("Enter a group name and select at least 2 participants", "error");
            return;
        }
        try {
            const res = await apiClient.post("/chat/groups", { name: groupName.trim(), participants: ids });
            await refreshConversations?.();
            if (res.data?.data?._id) {
                setSelectedId(res.data.data._id);
            }
            setShowGroupModal(false);
            setGroupName("");
            setMemberSearchQuery("");
            setMemberResults([]);
            setSelectedMembers([]);
            toast("Group chat created", "success");
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to create group", "error");
        }
    };

    // Handle initial user from query params
    useEffect(() => {
        const targetUserId = searchParams.get("user");
        if (targetUserId) {
            const ensureConversation = async () => {
                try {
                    const res = await apiClient.get(`/chat/conversation/user/${targetUserId}`);
                    if (res.data.success) {
                        setSelectedId(res.data.data._id);
                    }
                } catch (err) {
                    console.error("Failed to ensure conversation", err);
                }
            };
            ensureConversation();
        }
    }, [searchParams]);

    const handleSend = () => {
        if (!messageInput.trim()) return;
        const replyOptions = replyingTo?._id
            ? {
                  replyToMessageId: replyingTo._id,
                  replyPreview: {
                      content:
                          replyingTo.content ||
                          (replyingTo.messageType === "voice" ? "Voice note" : "Attachment"),
                      senderName:
                          replyingTo.sender?.name || replyingTo.sender?.username || "User",
                      messageType: replyingTo.messageType || "text",
                  },
              }
            : undefined;
        sendMessage(messageInput, [], replyOptions);
        setMessageInput("");
        setReplyingTo(null);
        sendTyping(false);
    };

    const handleSelectTheme = async (patch: Partial<ChatTheme>) => {
        if (!selectedId) return;
        setSavingTheme(true);
        try {
            await updateChatTheme(selectedId, patch);
            toast(`Chat theme set to ${patch.name || "custom"}`, "success");
        } catch {
            toast("Failed to update chat theme", "error");
        } finally {
            setSavingTheme(false);
        }
    };

    const stopRecordingCleanup = () => {
        if (recordTimerRef.current) {
            clearInterval(recordTimerRef.current);
            recordTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordSec(0);
    };

    // Release active microphone stream/recorder tracks if user navigates away while recording
    useEffect(() => {
        return () => {
            if (recordTimerRef.current) {
                clearInterval(recordTimerRef.current);
                recordTimerRef.current = null;
            }
            const rec = mediaRecorderRef.current;
            if (rec) {
                rec.onstop = null;
                if (rec.state !== "inactive") {
                    try { rec.stop(); } catch { /* ignore */ }
                }
                rec.stream?.getTracks().forEach((t) => t.stop());
                mediaRecorderRef.current = null;
            }
        };
    }, []);

    const startVoiceRecording = async () => {
        if (!selectedId || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
            toast("Voice recording is not supported in this browser.", "error");
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mimeType = typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
                ? "audio/webm"
                : undefined;
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            audioChunksRef.current = [];
            recordDurationRef.current = 0;

            recorder.ondataavailable = (ev) => {
                if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
            };
            recorder.onstop = async () => {
                stream.getTracks().forEach((t) => t.stop());
                const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
                const durationSec = Math.max(1, recordDurationRef.current);
                stopRecordingCleanup();
                if (blob.size < 256) return;

                setUploadingImage(true);
                try {
                    const ext = (recorder.mimeType || "").includes("mp4") ? "m4a" : "webm";
                    const file = new File([blob], `voice-${Date.now()}.${ext}`, {
                        type: recorder.mimeType || "audio/webm",
                    });
                    const uploaded = await uploadMediaFile(file);
                    await sendMessage("", [{
                        url: uploaded.url,
                        publicId: uploaded.publicId,
                        fileType: "audio",
                    }], {
                        messageType: "voice",
                        voiceMeta: {
                            durationSec,
                            waveform: [0.35, 0.7, 0.5, 0.9, 0.6, 0.4, 0.85, 0.6, 0.75, 0.4, 0.65, 0.5],
                        },
                    });
                    toast("Voice note sent", "success");
                } catch {
                    toast("Failed to upload voice note", "error");
                } finally {
                    setUploadingImage(false);
                }
            };

            mediaRecorderRef.current = recorder;
            recorder.start();
            setIsRecording(true);
            setRecordSec(0);
            recordTimerRef.current = setInterval(() => {
                recordDurationRef.current += 1;
                setRecordSec(recordDurationRef.current);
            }, 1000);
        } catch {
            toast("Microphone permission denied.", "error");
        }
    };

    const finishVoiceRecording = () => {
        const rec = mediaRecorderRef.current;
        if (rec && rec.state !== "inactive") {
            rec.stop();
        } else {
            stopRecordingCleanup();
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') handleSend();
    };

    const debouncedSendTyping = useDebouncedCallback((val: boolean) => {
        sendTyping(val);
    }, 500);

    const onTyping = (val: string) => {
        setMessageInput(val);
        debouncedSendTyping(val.length > 0);
    };

    const getOtherParticipant = (participants: any[]) => {
        if (!participants || participants.length === 0) return { name: "Unknown", avatar: "" };
        return participants.find(p => (p?._id || p?.id) !== (user?.id || user?._id)) || participants[0];
    };

    const filteredConversations = conversations.filter((chat) => {
        const query = chatQuery.trim().toLowerCase();
        if (!query) return true;
        const other = getOtherParticipant(chat.participants);
        const haystack = `${chat.isGroup ? chat.groupName || "" : other.name || ""} ${other.username || ""}`.toLowerCase();
        return haystack.includes(query);
    });

    const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !selectedId) return;

        setUploadingImage(true);
        try {
            const uploaded = await uploadMediaFile(file);
            const wasViewOnce = nextViewOnce;
            setNextViewOnce(false);
            sendMessage(wasViewOnce ? "View-once photo" : "", [{
                url: uploaded.url,
                publicId: uploaded.publicId,
                fileType: uploaded.resourceType
            }], {
                viewOnce: wasViewOnce,
                ...(replyingTo?._id ? { replyToMessageId: replyingTo._id, replyPreview: { content: replyingTo.content, senderName: replyingTo.sender?.name || "User", messageType: replyingTo.messageType } } : {}),
            });
            if (replyingTo) setReplyingTo(null);
            toast(wasViewOnce ? "View-once media sent" : "Image sent", "success");
        } catch (err) {
            console.error("Failed to upload image", err);
            toast("Failed to upload image", "error");
        } finally {
            setUploadingImage(false);
        }
    };

    const isImageAttachment = (attachment: any) =>
        attachment.fileType === "image" ||
        (typeof attachment.url === "string" && /\.(png|jpe?g|gif|webp|avif|svg)(\?.*)?$/i.test(attachment.url));

    return (
        <div className="flex h-[calc(100vh-6.5rem)] w-full rounded-xl overflow-hidden bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08]">
            {/* Left Sidebar (Conversations List) */}
            <div className={`w-full md:w-80 border-r border-white/[0.08] flex flex-col bg-[#111113]/50 ${selectedId ? "hidden md:flex" : "flex"}`}>
                {/* Header */}
                <div className="p-3.5 border-b border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-bold text-white tracking-tight">Messages</h2>
                        <button
                            type="button"
                            onClick={() => setShowGroupModal(true)}
                            title="New Group Chat"
                            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 text-xs flex items-center gap-1"
                        >
                            <Users className="w-3.5 h-3.5" /> Group
                        </button>
                    </div>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                        <input
                            type="text"
                            placeholder="Search chats..."
                            value={chatQuery}
                            onChange={(e) => setChatQuery(e.target.value)}
                            className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg py-1.5 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/30"
                        />
                    </div>
                </div>

                {/* List */}
                <NotesStrip />
                <div className="flex-1 overflow-y-auto w-full custom-scrollbar divide-y divide-white/[0.04]">
                    {filteredConversations.length > 0 ? (
                        filteredConversations.map((chat) => {
                            const other = getOtherParticipant(chat.participants);
                            const isSelected = selectedId === chat._id;
                            return (
                                <div
                                    key={chat._id}
                                    role="button"
                                    tabIndex={0}
                                    aria-pressed={isSelected}
                                    onClick={() => setSelectedId(chat._id)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            setSelectedId(chat._id);
                                        }
                                    }}
                                    className={`p-3.5 flex items-center gap-3 cursor-pointer transition-colors w-full ${
                                        isSelected
                                            ? "bg-white/[0.08]"
                                            : "hover:bg-white/[0.03]"
                                    }`}
                                >
                                    <div className="relative flex-shrink-0">
                                        <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800 border border-white/10 relative">
                                            <Image src={safeImageSrc(other.avatar, "https://api.dicebear.com/7.x/avataaars/svg?seed=user")} alt={other.name} fill unoptimized className="object-cover" />
                                        </div>
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-baseline mb-0.5">
                                            <h3 className="font-medium text-white text-xs truncate">{chat.isGroup ? chat.groupName : other.name}</h3>
                                            <span className="text-[10px] text-zinc-500 flex-shrink-0">{safeFormatDate(chat.updatedAt, "h:mm a")}</span>
                                        </div>
                                        <div className="text-[11px] text-zinc-400 truncate">
                                            {chat.lastMessage?.content || "No messages yet"}
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    ) : (
                        <div className="p-8 text-center text-zinc-500 text-xs">
                            {conversations.length > 0 ? "No chats match your search" : "No conversations yet"}
                        </div>
                    )}
                </div>
            </div>

            {/* Right Panel (Active Chat Window) */}
            <div className={`flex-1 flex-col bg-[#09090b]/50 relative overflow-hidden ${selectedId ? "flex" : "hidden md:flex"}`}>
                {activeChat ? (
                    <>
                        {/* Chat Header */}
                        <div className="p-3.5 border-b border-white/[0.08] flex justify-between items-center bg-[#111113]/80 backdrop-blur-md absolute top-0 w-full z-10">
                            <div className="flex items-center gap-3">
                                <button
                                    onClick={() => setSelectedId(null)}
                                    className="md:hidden p-1 text-zinc-400 hover:text-white"
                                    title="Back"
                                >
                                    &larr;
                                </button>
                                <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-800 border border-white/10 relative">
                                    <Image src={safeImageSrc(getOtherParticipant(activeChat.participants).avatar, "https://api.dicebear.com/7.x/avataaars/svg?seed=user")} fill unoptimized className="object-cover" alt="Avatar" />
                                </div>
                                <div>
                                    <h2 className="font-semibold text-xs text-white">{activeChat.isGroup ? activeChat.groupName : getOtherParticipant(activeChat.participants).name}</h2>
                                    <p className="text-[10px] text-zinc-400">{isTyping ? "typing..." : "Active"}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 text-zinc-400 relative">
                                <button
                                    type="button"
                                    aria-label="Chat theme"
                                    title="Chat Theme & Wallpaper"
                                    onClick={() => setShowThemeModal(true)}
                                    className="p-1.5 rounded-lg hover:text-white hover:bg-white/[0.06] transition-colors"
                                    style={{ color: activeTheme.accentColor }}
                                >
                                    <Palette className="w-4 h-4" />
                                </button>
                                {callsEnabled && (
                                    <>
                                        <Phone
                                            className="w-4 h-4 cursor-pointer hover:text-white transition-colors"
                                            onClick={() => activeChat && startCall(activeChat._id, "audio", activeChat.groupName || getOtherParticipant(activeChat.participants)?.name || "Voice Call")}
                                        />
                                        <Video
                                            className="w-4 h-4 cursor-pointer hover:text-white transition-colors"
                                            onClick={() => activeChat && startCall(activeChat._id, "video", activeChat.groupName || getOtherParticipant(activeChat.participants)?.name || "Video Call")}
                                        />
                                    </>
                                )}
                                <button
                                    type="button"
                                    aria-label="Conversation options"
                                    onClick={() => setShowChatMenu(v => !v)}
                                    className="p-1 rounded hover:bg-white/[0.06] hover:text-white transition-colors"
                                >
                                    <MoreVertical className="w-4 h-4" />
                                </button>
                                {showChatMenu && (
                                    <div className="absolute right-0 top-8 w-44 bg-[#18181b] border border-white/[0.1] rounded-xl shadow-2xl py-1 z-30 text-xs">
                                        {!activeChat.isGroup && getOtherParticipant(activeChat.participants)?.username && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setShowChatMenu(false);
                                                    router.push(`/profile/${getOtherParticipant(activeChat.participants).username}`);
                                                }}
                                                className="w-full px-3 py-2 text-left text-zinc-200 hover:bg-white/[0.06] flex items-center gap-2"
                                            >
                                                <User className="w-3.5 h-3.5" /> View Profile
                                            </button>
                                        )}
                                        <div className="px-3 py-2 border-b border-white/[0.06] space-y-1.5">
                                            <p className="text-[10px] uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                                                <Timer className="w-3 h-3 text-amber-400" /> Disappearing Timer
                                            </p>
                                            <div className="grid grid-cols-2 gap-1">
                                                {(["off", "after_read", "24h", "7d"] as const).map((m) => (
                                                    <button
                                                        key={m}
                                                        type="button"
                                                        onClick={async () => {
                                                            setShowChatMenu(false);
                                                            await updateEphemeralMode(activeChat._id, m).catch(() => {});
                                                            toast(`Disappearing messages: ${m}`, "info");
                                                        }}
                                                        className={`px-2 py-1 rounded text-[10px] font-medium border ${
                                                            (activeChat.ephemeralMode || "off") === m
                                                                ? "border-amber-400 bg-amber-500/15 text-amber-200"
                                                                : "border-white/10 text-zinc-300 hover:bg-white/[0.06]"
                                                        }`}
                                                    >
                                                        {m === "after_read" ? "After Read" : m.toUpperCase()}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        {!activeChat.isGroup && (getOtherParticipant(activeChat.participants)?._id || getOtherParticipant(activeChat.participants)?.id) && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const targetId = getOtherParticipant(activeChat.participants)._id || getOtherParticipant(activeChat.participants).id;
                                                        setShowChatMenu(false);
                                                        try {
                                                            const res = await apiClient.post("/interactions/mute", { userId: targetId });
                                                            toast(res.data?.muted ? "User muted" : "User unmuted", "info");
                                                        } catch {
                                                            toast("Failed to toggle mute", "error");
                                                        }
                                                    }}
                                                    className="w-full px-3 py-2 text-left text-zinc-200 hover:bg-white/[0.06] flex items-center gap-2"
                                                >
                                                    <VolumeX className="w-3.5 h-3.5" /> Mute / Unmute
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const targetId = getOtherParticipant(activeChat.participants)._id || getOtherParticipant(activeChat.participants).id;
                                                        setShowChatMenu(false);
                                                        try {
                                                            const res = await apiClient.post("/interactions/block", { userId: targetId });
                                                            toast(res.data?.blocked ? "User blocked" : "User unblocked", "info");
                                                            if (res.data?.blocked) setSelectedId(null);
                                                        } catch {
                                                            toast("Failed to toggle block", "error");
                                                        }
                                                    }}
                                                    className="w-full px-3 py-2 text-left text-rose-400 hover:bg-rose-500/10 flex items-center gap-2"
                                                >
                                                    <Ban className="w-3.5 h-3.5" /> Block / Unblock
                                                </button>
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Messages Timeline */}
                        <div
                            className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 pt-20 custom-scrollbar transition-all"
                            style={{ background: activeTheme.wallpaperValue }}
                        >
                            {activeChat.contextType === "marketplace" && activeChat.contextRefId && (
                                <div className="mb-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
                                    <span className="text-amber-200 font-semibold">Marketplace Listing Thread</span>
                                    <button
                                        type="button"
                                        onClick={() => router.push(`/marketplace/${activeChat.contextRefId}`)}
                                        className="px-3 py-1 rounded-lg bg-amber-400 text-black font-bold text-[11px]"
                                    >
                                        View Listing
                                    </button>
                                </div>
                            )}
                            {loading && messages.length === 0 ? (
                                <div className="flex justify-center py-6">
                                    <Loader2 className="w-5 h-5 text-zinc-500 animate-spin" />
                                </div>
                            ) : (
                                <>
                                    {messages.map((msg, idx) => {
                                        if (msg.messageType === "system") {
                                            return (
                                                <div key={msg._id || idx} className="flex justify-center py-1">
                                                    <span className="px-3 py-1 rounded-full bg-black/40 border border-white/10 text-[11px] text-zinc-300 backdrop-blur-sm">
                                                        {msg.content}
                                                    </span>
                                                </div>
                                            );
                                        }

                                        const myId = String(user?.id || user?._id || "");
                                        const isMe = String(msg.sender?.id || msg.sender?._id || msg.sender) === myId;
                                        const timeStr = safeFormatDate(msg.createdAt, "h:mm a");
                                        const reactionCounts = (msg.reactions || []).reduce<Record<string, { count: number; mine: boolean }>>((acc, r) => {
                                            if (!r?.emoji) return acc;
                                            if (!acc[r.emoji]) acc[r.emoji] = { count: 0, mine: false };
                                            acc[r.emoji].count += 1;
                                            if (String(r.userId) === myId) acc[r.emoji].mine = true;
                                            return acc;
                                        }, {});

                                        return (
                                            <div key={msg._id || idx} className={`group flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                                                <div className={`max-w-[78%] sm:max-w-[66%] flex items-end gap-1.5 ${isMe ? "flex-row-reverse" : "flex-row"}`}>
                                                    <div
                                                        className={`p-3 rounded-xl text-xs leading-relaxed border border-white/10 ${
                                                            activeTheme.wallpaperBlur ? "backdrop-blur-md" : ""
                                                        } ${msg.status === "sending" ? "opacity-70" : ""}`}
                                                        style={{
                                                            backgroundColor: isMe ? activeTheme.senderBubbleColor : activeTheme.receiverBubbleColor,
                                                            color: isMe ? activeTheme.senderTextColor : activeTheme.receiverTextColor,
                                                        }}
                                                    >
                                                        {msg.replyPreview?.content && (
                                                            <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-black/20 border-l-2 border-current/60 text-[11px] opacity-85">
                                                                <p className="font-semibold text-[10px]">{msg.replyPreview.senderName || "Reply"}</p>
                                                                <p className="truncate">{msg.replyPreview.content}</p>
                                                            </div>
                                                        )}

                                                        {(msg.messageType === "offer" || msg.messageType === "booking") && msg.metadata ? (
                                                            <div className="space-y-2 min-w-[200px]">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span className="text-[10px] uppercase font-bold tracking-wider opacity-80">
                                                                        {msg.messageType === "offer" ? "Marketplace Offer" : "Booking Request"}
                                                                    </span>
                                                                    <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-bold uppercase">
                                                                        {msg.metadata.offerStatus || "pending"}
                                                                    </span>
                                                                </div>
                                                                <p className="text-sm font-bold">
                                                                    {msg.metadata.currency || "USD"} {msg.metadata.amount}
                                                                </p>
                                                                {msg.metadata.listingTitle && (
                                                                    <p className="text-[11px] opacity-85">{msg.metadata.listingTitle}</p>
                                                                )}
                                                                {msg.metadata.bookingDates && (
                                                                    <p className="text-[11px] opacity-80">Dates: {msg.metadata.bookingDates}</p>
                                                                )}
                                                                {msg.metadata.offerStatus === "pending" && !isMe && msg._id && (
                                                                    <div className="flex gap-1.5 pt-1">
                                                                        <button
                                                                            type="button"
                                                                            onClick={async () => {
                                                                                try {
                                                                                    await apiClient.patch(`/marketplace/offers/${msg._id}`, { action: "accepted" });
                                                                                    toast("Offer accepted!", "success");
                                                                                } catch (err: any) {
                                                                                    toast(err.response?.data?.message || "Failed to accept offer", "error");
                                                                                }
                                                                            }}
                                                                            className="flex-1 py-1.5 rounded bg-emerald-500 text-black text-[11px] font-bold"
                                                                        >
                                                                            Accept
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={async () => {
                                                                                try {
                                                                                    await apiClient.patch(`/marketplace/offers/${msg._id}`, { action: "declined" });
                                                                                    toast("Offer declined", "info");
                                                                                } catch {
                                                                                    toast("Could not decline offer", "error");
                                                                                }
                                                                            }}
                                                                            className="flex-1 py-1.5 rounded bg-rose-500/20 text-rose-200 text-[11px] font-bold"
                                                                        >
                                                                            Decline
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : null}

                                                        {msg.viewOnce ? (
                                                            msg.consumed ? (
                                                                <div className="flex items-center gap-2 text-[11px] opacity-75 py-1">
                                                                    <Flame className="w-3.5 h-3.5" />
                                                                    <span>Opened view-once media</span>
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={async () => {
                                                                        if (!msg._id || isMe) {
                                                                            toast(isMe ? "View-once media sent" : "Cannot open", "info");
                                                                            return;
                                                                        }
                                                                        try {
                                                                            const opened = await consumeViewOnce(msg._id);
                                                                            const firstUrl = opened?.attachments?.[0]?.url;
                                                                            if (firstUrl) {
                                                                                setViewOnceReveal({ url: firstUrl, content: opened.content });
                                                                            }
                                                                        } catch {
                                                                            toast("View-once media has expired", "info");
                                                                        }
                                                                    }}
                                                                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/25 border border-current/25 text-xs font-semibold hover:bg-black/35"
                                                                >
                                                                    <Flame className="w-3.5 h-3.5 text-amber-400" />
                                                                    <span>{isMe ? "Sent 1x Photo" : "Tap to View Once"}</span>
                                                                </button>
                                                            )
                                                        ) : (
                                                            <>
                                                                {msg.attachments && msg.attachments.length > 0 && (
                                                                    <div className="space-y-2 mb-1.5">
                                                                        {msg.attachments.map((attachment: any, attIdx: number) =>
                                                                            attachment.fileType === "audio" || msg.messageType === "voice" ? (
                                                                                <VoiceNotePlayer
                                                                                    key={attIdx}
                                                                                    url={attachment.url}
                                                                                    durationSec={msg.voiceMeta?.durationSec}
                                                                                    waveform={msg.voiceMeta?.waveform}
                                                                                    isMe={isMe}
                                                                                />
                                                                            ) : isImageAttachment(attachment) ? (
                                                                                <Image
                                                                                    key={attIdx}
                                                                                    src={attachment.url}
                                                                                    alt="Attachment"
                                                                                    width={240}
                                                                                    height={160}
                                                                                    unoptimized
                                                                                    className="rounded-lg object-cover w-full max-w-[240px] border border-white/10"
                                                                                />
                                                                            ) : attachment.fileType === "video" ? (
                                                                                <video key={attIdx} src={attachment.url} controls className="rounded-lg w-full max-w-[240px]" />
                                                                            ) : (
                                                                                <a
                                                                                    key={attIdx}
                                                                                    href={safeHref(attachment.url)}
                                                                                    target="_blank"
                                                                                    rel="noreferrer"
                                                                                    className="underline break-all text-xs opacity-90"
                                                                                >
                                                                                    {attachment.url}
                                                                                </a>
                                                                            )
                                                                        )}
                                                                    </div>
                                                                )}
                                                                {msg.content}
                                                            </>
                                                        )}
                                                    </div>

                                                    {msg._id && (
                                                        <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 relative">
                                                            <button
                                                                type="button"
                                                                title="Reply"
                                                                onClick={() => setReplyingTo(msg)}
                                                                className="p-1 rounded-full bg-black/50 text-zinc-300 hover:text-white"
                                                            >
                                                                <Reply className="w-3 h-3" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                title="React"
                                                                onClick={() => setReactionTargetId((prev) => (prev === msg._id ? null : msg._id || null))}
                                                                className="px-1.5 py-0.5 rounded-full bg-black/50 text-[11px] hover:bg-black/70"
                                                            >
                                                                {activeTheme.quickEmoji}
                                                            </button>
                                                            {reactionTargetId === msg._id && (
                                                                <div className={`absolute bottom-7 ${isMe ? "right-0" : "left-0"} z-30 flex items-center gap-1 px-2 py-1 rounded-full bg-zinc-900 border border-white/15 shadow-xl`}>
                                                                    {CHAT_QUICK_REACTIONS.map((emoji) => (
                                                                        <button
                                                                            key={emoji}
                                                                            type="button"
                                                                            onClick={() => {
                                                                                toggleReaction(msg._id!, emoji);
                                                                                setReactionTargetId(null);
                                                                            }}
                                                                            className="hover:scale-125 transition-transform text-xs px-0.5"
                                                                        >
                                                                            {emoji}
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>

                                                {Object.keys(reactionCounts).length > 0 && msg._id && (
                                                    <div className="flex flex-wrap gap-1 mt-1">
                                                        {Object.entries(reactionCounts).map(([emoji, info]) => (
                                                            <button
                                                                key={emoji}
                                                                type="button"
                                                                onClick={() => toggleReaction(msg._id!, emoji)}
                                                                className={`px-1.5 py-0.5 rounded-full text-[10px] border transition-colors ${
                                                                    info.mine
                                                                        ? "bg-emerald-500/20 border-emerald-400/50 text-white"
                                                                        : "bg-black/50 border-white/10 text-zinc-300"
                                                                }`}
                                                            >
                                                                {emoji} {info.count > 1 ? info.count : ""}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}

                                                <div className={`text-[10px] text-zinc-400 mt-1 flex items-center gap-1 ${isMe ? "justify-end" : "justify-start"}`}>
                                                    {timeStr}
                                                    {isMe && msg.status === "sending" && <Clock className="w-3 h-3 text-zinc-400 ml-1" />}
                                                    {isMe && msg.status !== "sending" && <CheckCheck className="w-3 h-3 text-zinc-300 ml-1" />}
                                                </div>
                                            </div>
                                        );
                                    })}
                                    <div ref={messagesEndRef} />
                                </>
                            )}
                        </div>

                        {/* Input Area */}
                        <div className="p-3 bg-[#111113]/80 border-t border-white/[0.08] backdrop-blur-md space-y-2">
                            {replyingTo && (
                                <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/[0.05] border-l-2 border-emerald-400 text-xs">
                                    <div className="min-w-0">
                                        <p className="text-[10px] font-semibold text-emerald-400">
                                            Replying to {replyingTo.sender?.name || replyingTo.sender?.username || "message"}
                                        </p>
                                        <p className="text-zinc-300 truncate text-[11px]">
                                            {replyingTo.content || (replyingTo.messageType === "voice" ? "Voice note" : "Attachment")}
                                        </p>
                                    </div>
                                    <button type="button" onClick={() => setReplyingTo(null)} className="text-zinc-400 hover:text-white ml-2">
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            )}
                            {smartReplies.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {smartReplies.map((reply, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => {
                                                setMessageInput(reply);
                                                setSmartReplies([]);
                                            }}
                                            className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px] hover:bg-emerald-500/20"
                                        >
                                            {reply}
                                        </button>
                                    ))}
                                </div>
                            )}
                            <div className="flex items-center gap-2 relative">
                                <button
                                    type="button"
                                    onClick={handleFetchSmartReplies}
                                    title="Suggest Smart Replies"
                                    className="p-2 text-emerald-400 hover:bg-white/[0.06] rounded-lg transition-colors"
                                >
                                    <Sparkles className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setNextViewOnce((v) => !v)}
                                    title="Toggle View-Once next photo"
                                    className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition-colors ${
                                        nextViewOnce
                                            ? "border-amber-400 bg-amber-500/20 text-amber-300"
                                            : "border-white/10 text-zinc-400 hover:text-white"
                                    }`}
                                >
                                    1x
                                </button>
                                <button
                                    type="button"
                                    onClick={() => imageInputRef.current?.click()}
                                    disabled={uploadingImage}
                                    className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.06] transition-colors disabled:opacity-50"
                                >
                                    {uploadingImage ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                                </button>
                                <input
                                    ref={imageInputRef}
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={handleImageSelect}
                                />
                                {voiceNotesEnabled && (
                                    <button
                                        type="button"
                                        onClick={isRecording ? finishVoiceRecording : startVoiceRecording}
                                        disabled={uploadingImage}
                                        title={isRecording ? `Stop & send (${recordSec}s)` : "Record voice note"}
                                        className={`p-2 rounded-lg transition-colors flex items-center gap-1 ${
                                            isRecording
                                                ? "bg-rose-500/20 text-rose-400 animate-pulse"
                                                : "text-zinc-400 hover:text-white hover:bg-white/[0.06]"
                                        }`}
                                    >
                                        {isRecording ? (
                                            <>
                                                <Square className="w-3.5 h-3.5 fill-current" />
                                                <span className="text-[10px] font-mono">{recordSec}s</span>
                                            </>
                                        ) : (
                                            <Mic className="w-4 h-4" />
                                        )}
                                    </button>
                                )}
                                <input
                                    type="text"
                                    value={messageInput}
                                    onKeyDown={handleKeyDown}
                                    onChange={(e) => onTyping(e.target.value)}
                                    placeholder={isRecording ? "Recording voice note..." : "Type a message..."}
                                    disabled={isRecording}
                                    className="flex-1 bg-white/[0.04] border border-white/[0.08] rounded-lg py-2 px-3.5 text-xs text-white focus:outline-none focus:border-white/30 placeholder-zinc-500 disabled:opacity-60"
                                />
                                <button
                                    type="button"
                                    onClick={handleSend}
                                    disabled={!messageInput.trim() || isRecording}
                                    className="btn-primary !p-2 !rounded-lg disabled:opacity-40"
                                >
                                    <Send className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                        <div className="w-12 h-12 bg-white/[0.04] border border-white/[0.08] rounded-xl flex items-center justify-center mb-3">
                            <Send className="w-5 h-5 text-zinc-400" />
                        </div>
                        <h3 className="text-sm font-semibold text-white mb-1">Your Messages</h3>
                        <p className="text-zinc-500 text-xs max-w-xs mx-auto">
                            Select a chat or start a new conversation to communicate.
                        </p>
                    </div>
                )}
            </div>
            {viewOnceReveal && (
                <div
                    className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
                    onClick={() => setViewOnceReveal(null)}
                >
                    <div className="max-w-lg w-full bg-zinc-900 border border-white/15 rounded-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                                <Flame className="w-4 h-4" /> View-Once Media (Closes permanently)
                            </span>
                            <button type="button" onClick={() => setViewOnceReveal(null)} className="text-zinc-400 hover:text-white">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <Image
                            src={viewOnceReveal.url}
                            alt="View once media"
                            width={600}
                            height={500}
                            unoptimized
                            className="w-full max-h-[68vh] object-contain rounded-xl bg-black"
                        />
                    </div>
                </div>
            )}
            {showThemeModal && activeChat && (
                <ChatThemeModal
                    currentTheme={activeTheme}
                    saving={savingTheme}
                    onClose={() => setShowThemeModal(false)}
                    onSelect={handleSelectTheme}
                />
            )}
            {showGroupModal && (
                <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true">
                    <form onSubmit={handleCreateGroup} className="w-full max-w-sm bg-zinc-900 border border-white/10 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-white">New Group Chat</h3>
                            <button type="button" onClick={() => setShowGroupModal(false)} className="text-zinc-400 hover:text-white" aria-label="Close group modal">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <input
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            placeholder="Group name"
                            className="w-full bg-zinc-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white"
                        />
                        {selectedMembers.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {selectedMembers.map((m) => {
                                    const mid = String(m.id || m._id);
                                    return (
                                        <span key={mid} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/10 text-[11px] text-white">
                                            @{m.username || m.name}
                                            <button
                                                type="button"
                                                onClick={() => setSelectedMembers(prev => prev.filter(p => String(p.id || p._id) !== mid))}
                                                className="text-zinc-400 hover:text-white"
                                                aria-label={`Remove ${m.username}`}
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                        <input
                            value={memberSearchQuery}
                            onChange={(e) => setMemberSearchQuery(e.target.value)}
                            placeholder="Search creators by name or @username..."
                            className="w-full bg-zinc-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white"
                        />
                        {(searchingMembers || memberResults.length > 0) && (
                            <div className="max-h-40 overflow-y-auto bg-zinc-950 border border-white/10 rounded-lg divide-y divide-white/[0.06]">
                                {searchingMembers ? (
                                    <div className="p-3 text-center text-[11px] text-zinc-500">Searching...</div>
                                ) : memberResults.map((u) => {
                                    const uid = String(u.id || u._id);
                                    const chosen = selectedMembers.some(m => String(m.id || m._id) === uid);
                                    return (
                                        <button
                                            key={uid}
                                            type="button"
                                            onClick={() => {
                                                if (!chosen) setSelectedMembers(prev => [...prev, u]);
                                            }}
                                            className="w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-white/[0.04]"
                                        >
                                            <span className="text-white truncate">{u.name} <span className="text-zinc-500">@{u.username}</span></span>
                                            <span className="text-[10px] text-emerald-400">{chosen ? "Added" : "+ Add"}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                        <button type="submit" disabled={!groupName.trim() || selectedMembers.length < 2} className="btn-primary w-full text-xs py-2 disabled:opacity-40">
                            Create Group ({selectedMembers.length} selected)
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}

export default function MessagesPage() {
    return (
        <ModuleGuard moduleId="chat">
            <Suspense fallback={<div>Loading...</div>}>
                <MessagesContent />
            </Suspense>
        </ModuleGuard>
    );
}
