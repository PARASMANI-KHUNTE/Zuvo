"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Radio, Hand, Mic, MicOff, Users, Power, Loader2 } from "lucide-react";
import { Room, RoomEvent, Track } from "livekit-client";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function SpaceRoomPage() {
    const { id } = useParams();
    const router = useRouter();
    const { user } = useAuth();
    const { socket } = useSocket();
    const { toast } = useToast();

    const [space, setSpace] = useState<any>(null);
    const [canPublish, setCanPublish] = useState(false);
    const [micOn, setMicOn] = useState(false);
    const [handRaised, setHandRaised] = useState(false);
    const [loading, setLoading] = useState(true);
    const roomRef = useRef<Room | null>(null);
    const audioContainerRef = useRef<HTMLDivElement>(null);

    const viewerId = (user?._id || user?.id || "").toString();

    const joinAudioRoom = useCallback(async () => {
        if (!id) return;
        setLoading(true);
        try {
            const res = await apiClient.post(`/spaces/${id}/join`);
            const data = res.data?.data;
            setSpace(data.space);
            setCanPublish(Boolean(data.canPublish));
            setHandRaised(Array.isArray(data.space?.handRaisedIds) && data.space.handRaisedIds.includes(viewerId));

            if (roomRef.current) roomRef.current.disconnect();
            const room = new Room();
            roomRef.current = room;
            room.on(RoomEvent.TrackSubscribed, (track) => {
                if (track.kind === Track.Kind.Audio && audioContainerRef.current) {
                    const el = track.attach();
                    audioContainerRef.current.appendChild(el);
                }
            });
            try {
                await room.connect(data.livekitUrl, data.token);
                if (data.canPublish) {
                    await room.localParticipant.setMicrophoneEnabled(true);
                    setMicOn(true);
                }
            } catch {
                // LiveKit node optional in UI preview
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not join Space", "error");
        } finally {
            setLoading(false);
        }
    }, [id, viewerId, toast]);

    useEffect(() => {
        joinAudioRoom();
        return () => {
            roomRef.current?.disconnect();
        };
    }, [joinAudioRoom]);

    useEffect(() => {
        if (!socket || !id) return;
        socket.emit("stream:join", id);
        const onSpeakerUpdated = () => { joinAudioRoom(); };
        const onHandToggled = (payload: any) => {
            if (!payload?.userId) return;
            setSpace((prev: any) => {
                if (!prev) return prev;
                const current: string[] = Array.isArray(prev.handRaisedIds) ? prev.handRaisedIds.map(String) : [];
                const next = payload.raised
                    ? Array.from(new Set([...current, String(payload.userId)]))
                    : current.filter((uid) => uid !== String(payload.userId));
                return { ...prev, handRaisedIds: next };
            });
        };
        const onEnded = () => {
            toast("Audio Space has ended", "info");
            router.push("/spaces");
        };
        socket.on("space:speaker_updated", onSpeakerUpdated);
        socket.on("space:hand_toggled", onHandToggled);
        socket.on("space:ended", onEnded);
        return () => {
            socket.emit("stream:leave", id);
            socket.off("space:speaker_updated", onSpeakerUpdated);
            socket.off("space:hand_toggled", onHandToggled);
            socket.off("space:ended", onEnded);
        };
    }, [socket, id, joinAudioRoom, router, toast]);

    const isHost = Boolean(viewerId && space?.hostId?.toString() === viewerId);

    const handleToggleHand = async () => {
        const res = await apiClient.post(`/spaces/${id}/hand`).catch(() => null);
        if (res?.data?.success) {
            setHandRaised(res.data.data.raised);
        }
    };

    const handlePromote = async (targetUserId: string, action: "promote" | "demote") => {
        try {
            await apiClient.patch(`/spaces/${id}/speakers/${targetUserId}`, { action });
            toast(action === "promote" ? "Speaker added to stage" : "Moved to listeners", "success");
            joinAudioRoom();
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to update speaker role", "error");
        }
    };

    const handleToggleMic = async () => {
        const next = !micOn;
        setMicOn(next);
        await roomRef.current?.localParticipant?.setMicrophoneEnabled(next).catch(() => null);
    };

    const handleEndSpace = async () => {
        await apiClient.post(`/spaces/${id}/end`).catch(() => null);
        router.push("/spaces");
    };

    if (loading) {
        return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>;
    }

    if (!space) {
        return <div className="text-center py-16 text-xs text-zinc-400">Space not found or ended.</div>;
    }

    return (
        <ModuleGuard moduleId="calls">
            <div className="w-full max-w-3xl mx-auto space-y-6">
                <div ref={audioContainerRef} className="hidden" />
                <div className="bg-gradient-to-br from-violet-950/60 to-[#111113] border border-violet-500/30 rounded-2xl p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-violet-300">
                                <Radio className="w-3.5 h-3.5 animate-pulse" /> Live Audio Space · {space.category}
                            </span>
                            <h1 className="text-xl font-bold text-white mt-1">{space.title}</h1>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-white/[0.08] text-xs text-zinc-200 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5" /> {space.viewerCount || 1} listeners
                        </span>
                    </div>

                    {/* Stage Speakers */}
                    <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">On Stage</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {(space.speakers || []).map((sp: any) => (
                                <div key={sp._id} className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.1] flex flex-col items-center gap-1.5 text-center">
                                    <div className="w-11 h-11 rounded-full bg-violet-500/20 flex items-center justify-center text-sm font-bold text-white">
                                        {(sp.name || "S").charAt(0).toUpperCase()}
                                    </div>
                                    <p className="text-xs font-semibold text-white truncate max-w-full">{sp.name}</p>
                                    <span className="text-[10px] text-violet-300">
                                        {sp._id === space.hostId ? "Host" : "Speaker"}
                                    </span>
                                    {isHost && sp._id !== space.hostId && (
                                        <button
                                            type="button"
                                            onClick={() => handlePromote(sp._id, "demote")}
                                            className="text-[10px] text-amber-300 hover:underline"
                                        >
                                            Move to Listeners
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Raised Hands Queue for Host */}
                    {isHost && Array.isArray(space.handRaisedIds) && space.handRaisedIds.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-amber-500/30 space-y-2">
                            <p className="text-xs font-semibold text-amber-300">Raised Hands ({space.handRaisedIds.length})</p>
                            <div className="flex flex-wrap gap-2">
                                {space.handRaisedIds.map((uid: string) => (
                                    <button
                                        key={uid}
                                        type="button"
                                        onClick={() => handlePromote(uid, "promote")}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-semibold"
                                    >
                                        + Invite Speaker ({uid.slice(-4)})
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
                        <div className="flex items-center gap-2">
                            {canPublish ? (
                                <button
                                    type="button"
                                    onClick={handleToggleMic}
                                    className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                                        micOn ? "bg-emerald-500 text-black" : "bg-white/[0.08] text-white"
                                    }`}
                                >
                                    {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                                    {micOn ? "Mic On" : "Mic Muted"}
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleToggleHand}
                                    className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                                        handRaised ? "bg-amber-400 text-black" : "bg-white/[0.08] text-white"
                                    }`}
                                >
                                    <Hand className="w-3.5 h-3.5" />
                                    {handRaised ? "Hand Raised" : "Request to Speak"}
                                </button>
                            )}
                        </div>
                        {isHost && (
                            <button
                                type="button"
                                onClick={handleEndSpace}
                                className="px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-1.5"
                            >
                                <Power className="w-3.5 h-3.5" /> End Space
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </ModuleGuard>
    );
}
