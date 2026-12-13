"use client";
import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { Search, Send, Image as ImageIcon, Phone, Video, MoreVertical, CheckCheck, Loader2, Clock, Users, Sparkles, X, User, VolumeX, Ban } from "lucide-react";
import { useChat } from "@/hooks/useChat";
import { useAuth } from "@/context/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import apiClient from "@/lib/api";
import { useDebouncedCallback } from "@/hooks/useDebouncedCallback";
import { useToast } from "@/context/ToastContext";
import { safeImageSrc } from "@/lib/media";
import { uploadMediaFile } from "@/lib/mediaUpload";
import { safeFormatDate } from "@/lib/date";

import { Suspense } from "react";
import ModuleGuard from "@/app/components/ModuleGuard";

function MessagesContent() {
    const { user } = useAuth();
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
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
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
        refreshConversations
    } = useChat(selectedId || undefined);

    const activeChat = conversations.find(c => c._id === selectedId);

    useEffect(() => {
        if (conversations.length > 0 && !selectedId) {
            setSelectedId(conversations[0]._id);
        }
    }, [conversations, selectedId]);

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
        sendMessage(messageInput);
        setMessageInput("");
        sendTyping(false);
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
            sendMessage("", [{
                url: uploaded.url,
                publicId: uploaded.publicId,
                fileType: uploaded.resourceType
            }]);
            toast("Image sent", "success");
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
                                <Phone className="w-4 h-4 cursor-pointer hover:text-white transition-colors" onClick={() => toast("Voice call feature coming soon!", "info")} />
                                <Video className="w-4 h-4 cursor-pointer hover:text-white transition-colors" onClick={() => toast("Video call feature coming soon!", "info")} />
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
                        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 pt-20 custom-scrollbar">
                            {loading && messages.length === 0 ? (
                                <div className="flex justify-center py-6">
                                    <Loader2 className="w-5 h-5 text-zinc-500 animate-spin" />
                                </div>
                            ) : (
                                <>
                                    {messages.map((msg, idx) => {
                                        const isMe = (msg.sender?.id || msg.sender?._id || msg.sender) === (user?.id || user?._id);
                                        const timeStr = safeFormatDate(msg.createdAt, "h:mm a");
                                        return (
                                            <div key={msg._id || idx} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                                                <div className={`max-w-[75%] sm:max-w-[65%] ${isMe ? "order-2" : ""}`}>
                                                    <div
                                                        className={`p-3 rounded-xl text-xs leading-relaxed ${isMe
                                                            ? "bg-white text-zinc-950 rounded-tr-sm"
                                                            : "bg-white/[0.06] text-zinc-200 rounded-tl-sm border border-white/[0.08]"
                                                            } ${msg.status === 'sending' ? 'opacity-70' : ''}`}
                                                    >
                                                        {msg.attachments && msg.attachments.length > 0 && (
                                                            <div className="space-y-2 mb-1.5">
                                                                {msg.attachments.map((attachment: any, attIdx: number) => (
                                                                    isImageAttachment(attachment) ? (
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
                                                                            href={attachment.url}
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            className="underline break-all text-xs opacity-90"
                                                                        >
                                                                            {attachment.url}
                                                                        </a>
                                                                    )
                                                                ))}
                                                            </div>
                                                        )}
                                                        {msg.content}
                                                    </div>
                                                    <div className={`text-[10px] text-zinc-500 mt-1 flex items-center gap-1 ${isMe ? "justify-end" : "justify-start"}`}>
                                                        {timeStr}
                                                        {isMe && msg.status === 'sending' && <Clock className="w-3 h-3 text-zinc-500 ml-1" />}
                                                        {isMe && msg.status !== 'sending' && <CheckCheck className="w-3 h-3 text-zinc-400 ml-1" />}
                                                    </div>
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
                                <input
                                    type="text"
                                    value={messageInput}
                                    onKeyDown={handleKeyDown}
                                    onChange={(e) => onTyping(e.target.value)}
                                    placeholder="Type a message..."
                                    className="flex-1 bg-white/[0.04] border border-white/[0.08] rounded-lg py-2 px-3.5 text-xs text-white focus:outline-none focus:border-white/30 placeholder-zinc-500"
                                />
                                <button
                                    type="button"
                                    onClick={handleSend}
                                    disabled={!messageInput.trim()}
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
