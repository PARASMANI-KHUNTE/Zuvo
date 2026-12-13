"use client";
import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Music, Plus, Trash2, X } from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useToast } from "@/context/ToastContext";
import { safeImageSrc } from "@/lib/media";

interface InboxNote {
    _id: string;
    content: string;
    musicTitle?: string;
    audience?: string;
    isOwn?: boolean;
    author?: { _id?: string; name?: string; username?: string; avatar?: string };
}

export default function NotesStrip() {
    const { user } = useAuth();
    const { isModuleEnabled } = useWorkspace();
    const { toast } = useToast();

    const enabled = isModuleEnabled("notes");
    const [notes, setNotes] = useState<InboxNote[]>([]);
    const [modalOpen, setModalOpen] = useState(false);
    const [content, setContent] = useState("");
    const [musicTitle, setMusicTitle] = useState("");

    const fetchNotes = useCallback(async () => {
        if (!enabled) return;
        try {
            const res = await apiClient.get("/chat/notes");
            if (res.data?.success) {
                setNotes(Array.isArray(res.data.data) ? res.data.data : []);
            }
        } catch {
            // silent
        }
    }, [enabled]);

    useEffect(() => {
        fetchNotes();
    }, [fetchNotes]);

    const myNote = notes.find((n) => n.isOwn);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!content.trim() || content.trim().length > 60) {
            toast("Keep your note between 1 and 60 characters", "error");
            return;
        }
        try {
            await apiClient.post("/chat/notes", {
                content: content.trim(),
                musicTitle: musicTitle.trim(),
            });
            setModalOpen(false);
            toast("24h Note posted!", "success");
            fetchNotes();
        } catch {
            toast("Could not save note", "error");
        }
    };

    const handleDelete = async () => {
        try {
            await apiClient.delete("/chat/notes");
            setModalOpen(false);
            setContent("");
            setMusicTitle("");
            toast("Note cleared", "info");
            fetchNotes();
        } catch {
            toast("Failed to remove note", "error");
        }
    };

    if (!enabled) return null;

    return (
        <>
            <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center gap-3 overflow-x-auto custom-scrollbar">
                <button
                    type="button"
                    onClick={() => {
                        setContent(myNote?.content || "");
                        setMusicTitle(myNote?.musicTitle || "");
                        setModalOpen(true);
                    }}
                    className="flex flex-col items-center gap-1 flex-shrink-0 w-16"
                >
                    <div className="relative">
                        <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-800 border border-white/15 relative">
                            <Image
                                src={safeImageSrc(user?.avatar, `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.username || "me"}`)}
                                alt="Your note"
                                fill
                                unoptimized
                                className="object-cover"
                            />
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white text-zinc-950 flex items-center justify-center">
                            <Plus className="w-3 h-3" />
                        </span>
                    </div>
                    <span className="text-[10px] text-zinc-300 bg-white/[0.06] px-1.5 py-0.5 rounded-md max-w-full truncate">
                        {myNote ? myNote.content : "Add note"}
                    </span>
                </button>

                {notes.filter((n) => !n.isOwn).map((note) => (
                    <div key={note._id} className="flex flex-col items-center gap-1 flex-shrink-0 w-16">
                        <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-800 border border-emerald-400/50 relative">
                            <Image
                                src={safeImageSrc(
                                    note.author?.avatar,
                                    `https://api.dicebear.com/7.x/avataaars/svg?seed=${note.author?.username || "u"}`
                                )}
                                alt={note.author?.username || "note"}
                                fill
                                unoptimized
                                className="object-cover"
                            />
                        </div>
                        <span
                            title={`${note.content}${note.musicTitle ? ` · ${note.musicTitle}` : ""}`}
                            className="text-[10px] text-zinc-200 bg-emerald-500/15 border border-emerald-500/20 px-1.5 py-0.5 rounded-md max-w-full truncate"
                        >
                            {note.content}
                        </span>
                    </div>
                ))}
            </div>

            {modalOpen && (
                <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setModalOpen(false)}>
                    <form
                        onSubmit={handleSave}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-sm bg-zinc-900 border border-white/10 rounded-2xl p-5 space-y-3"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-white">Share 24h Inbox Note</h3>
                            <button type="button" onClick={() => setModalOpen(false)} className="text-zinc-400 hover:text-white">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="space-y-1">
                            <input
                                type="text"
                                maxLength={60}
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                placeholder="Share a quick thought (max 60 chars)..."
                                className="w-full bg-zinc-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white"
                            />
                            <p className="text-[10px] text-zinc-500 text-right">{content.length}/60</p>
                        </div>
                        <div className="flex items-center gap-2 bg-zinc-950 border border-white/10 rounded-lg px-3 py-2">
                            <Music className="w-3.5 h-3.5 text-emerald-400" />
                            <input
                                type="text"
                                maxLength={60}
                                value={musicTitle}
                                onChange={(e) => setMusicTitle(e.target.value)}
                                placeholder="Optional track / vibe..."
                                className="flex-1 bg-transparent text-xs text-white outline-none"
                            />
                        </div>
                        <div className="flex items-center justify-between pt-2">
                            {myNote ? (
                                <button type="button" onClick={handleDelete} className="text-xs text-rose-400 flex items-center gap-1">
                                    <Trash2 className="w-3.5 h-3.5" /> Delete Note
                                </button>
                            ) : <span />}
                            <button type="submit" disabled={!content.trim()} className="btn-primary !py-1.5 !px-4 text-xs disabled:opacity-40">
                                Share Note
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </>
    );
}
