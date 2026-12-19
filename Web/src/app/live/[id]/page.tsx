"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Eye, Heart, Send, Pin, UserPlus, Power, Loader2 } from "lucide-react";
import { Room, RoomEvent, Track } from "livekit-client";
import Hls from "hls.js";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function LiveStreamRoomPage() {
    const { id } = useParams();
    const router = useRouter();
    const { user } = useAuth();
    const { socket } = useSocket();
    const { toast } = useToast();

    const [stream, setStream] = useState<any>(null);
    const [canPublish, setCanPublish] = useState(false);
    const [comments, setComments] = useState<any[]>([]);
    const [pinnedComment, setPinnedComment] = useState<any>(null);
    const [commentInput, setCommentInput] = useState("");
    const [viewerCount, setViewerCount] = useState(0);
    const [heartsCount, setHeartsCount] = useState(0);
    const [cohostRequests, setCohostRequests] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const mediaStageRef = useRef<HTMLDivElement>(null);
    const videoElRef = useRef<HTMLVideoElement>(null);
    const roomRef = useRef<Room | null>(null);
    const hlsRef = useRef<Hls | null>(null);

    const viewerId = (user?._id || user?.id || "").toString();

    const loadAndConnect = useCallback(async () => {
        if (!id) return;
        setLoading(true);
        try {
            const res = await apiClient.get(`/streams/${id}`);
            const data = res.data?.data;
            setStream(data.stream);
            setCanPublish(Boolean(data.canPublish));
            setViewerCount(data.stream?.viewerCount || 0);
            setHeartsCount(data.stream?.heartsCount || 0);
            setPinnedComment(data.stream?.pinnedComment || null);

            // Disconnect any existing LiveKit session & clear stale media nodes before reconnecting
            if (roomRef.current) {
                roomRef.current.disconnect();
                roomRef.current = null;
            }
            if (mediaStageRef.current) {
                mediaStageRef.current.innerHTML = "";
            }

            // Try LiveKit connection if token present & stream live
            if (data.token && data.stream?.status === "live") {
                try {
                    const room = new Room();
                    roomRef.current = room;
                    room.on(RoomEvent.TrackSubscribed, (track) => {
                        if ((track.kind === Track.Kind.Video || track.kind === Track.Kind.Audio) && mediaStageRef.current) {
                            const el = track.attach();
                            el.className = track.kind === Track.Kind.Video ? "w-full h-full object-cover" : "hidden";
                            mediaStageRef.current.appendChild(el);
                        }
                    });
                    await room.connect(data.livekitUrl, data.token);
                    if (data.canPublish) {
                        await room.localParticipant.setCameraEnabled(true);
                        await room.localParticipant.setMicrophoneEnabled(true);
                        const camTrack = Array.from(room.localParticipant.videoTrackPublications.values())[0]?.track;
                        if (camTrack && mediaStageRef.current) {
                            const el = camTrack.attach();
                            el.className = "w-full h-full object-cover";
                            mediaStageRef.current.appendChild(el);
                        }
                    }
                } catch {
                    // Fallback to HLS/VOD player when LiveKit server isn't reachable
                }
            }

            // HLS / VOD playback fallback for ended recordings or configured HLS egress CDN
            const vodSource = data.stream?.recordingUrl || data.stream?.hlsUrl;
            if (hlsRef.current) {
                hlsRef.current.destroy();
                hlsRef.current = null;
            }
            if (vodSource && videoElRef.current) {
                if (vodSource.endsWith(".m3u8") && Hls.isSupported()) {
                    const hls = new Hls({ enableWorker: true });
                    hlsRef.current = hls;
                    hls.on(Hls.Events.ERROR, (_event, errData) => {
                        if (errData?.fatal) {
                            hls.destroy();
                            if (hlsRef.current === hls) hlsRef.current = null;
                        }
                    });
                    hls.loadSource(vodSource);
                    hls.attachMedia(videoElRef.current);
                } else {
                    videoElRef.current.src = vodSource;
                }
            }
        } catch {
            setStream(null);
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        loadAndConnect();
        return () => {
            roomRef.current?.disconnect();
            hlsRef.current?.destroy();
            hlsRef.current = null;
        };
    }, [loadAndConnect]);

    useEffect(() => {
        if (!socket || !id) return;
        socket.emit("stream:join", id);

        const onComment = (msg: any) => setComments((prev) => [...prev.slice(-100), msg]);
        const onViewers = (data: any) => { if (typeof data?.viewerCount === "number") setViewerCount(data.viewerCount); };
        const onHeart = (data: any) => { if (typeof data?.heartsCount === "number") setHeartsCount(data.heartsCount); };
        const onPin = (data: any) => setPinnedComment(data?.comment || null);
        const onCohostReq = (data: any) => {
            if (data?.user) {
                setCohostRequests((prev) => (prev.some((u) => u._id === data.user._id) ? prev : [...prev, data.user]));
            }
        };
        const onCohostGranted = (data: any) => {
            if (data?.userId === viewerId && data?.canPublish) {
                toast("You were approved as Co-Host! Reloading publish permissions...", "success");
                loadAndConnect();
            }
        };
        const onEnded = () => {
            toast("Stream ended", "info");
            loadAndConnect();
        };

        socket.on("stream:comment", onComment);
        socket.on("stream:viewers", onViewers);
        socket.on("stream:heart", onHeart);
        socket.on("stream:pin_comment", onPin);
        socket.on("stream:cohost_requested", onCohostReq);
        socket.on("stream:cohost_granted", onCohostGranted);
        socket.on("stream:ended", onEnded);

        return () => {
            socket.emit("stream:leave", id);
            socket.off("stream:comment", onComment);
            socket.off("stream:viewers", onViewers);
            socket.off("stream:heart", onHeart);
            socket.off("stream:pin_comment", onPin);
            socket.off("stream:cohost_requested", onCohostReq);
            socket.off("stream:cohost_granted", onCohostGranted);
            socket.off("stream:ended", onEnded);
        };
    }, [socket, id, viewerId, loadAndConnect, toast]);

    const isHost = Boolean(viewerId && stream?.hostId?.toString() === viewerId);

    const handleSendComment = (e: React.FormEvent) => {
        e.preventDefault();
        if (!socket || !commentInput.trim()) return;
        socket.emit("stream:comment", { streamId: id, text: commentInput.trim() });
        setCommentInput("");
    };

    const handleHeart = () => {
        if (!socket) return;
        socket.emit("stream:heart", { streamId: id });
    };

    const handleRequestCohost = async () => {
        try {
            await apiClient.post(`/streams/${id}/cohost/request`);
            toast("Co-host request sent to broadcaster", "info");
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to request co-host", "error");
        }
    };

    const handleApproveCohost = async (targetUserId: string) => {
        try {
            await apiClient.post(`/streams/${id}/cohost/approve`, { userId: targetUserId, approve: true });
            setCohostRequests((prev) => prev.filter((u) => u._id !== targetUserId));
            toast("Co-host added to stage", "success");
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to approve co-host", "error");
        }
    };

    const handleEndStream = async () => {
        try {
            await apiClient.post(`/streams/${id}/end`, {
                recordingUrl: stream?.recordingUrl || stream?.hlsUrl || "",
            });
            router.push("/live");
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to end stream", "error");
        }
    };

    if (loading) {
        return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>;
    }

    if (!stream) {
        return <div className="text-center py-16 text-xs text-zinc-400">Live stream not found.</div>;
    }

    return (
        <ModuleGuard moduleId="live">
            <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Video Stage */}
                <div className="lg:col-span-2 space-y-4">
                    <div className="relative aspect-video bg-black rounded-2xl overflow-hidden border border-white/[0.1]">
                        <video ref={videoElRef} controls playsInline className="w-full h-full object-cover" />
                        <div ref={mediaStageRef} className="absolute inset-0 pointer-events-none flex items-center justify-center" />
                        <div className="absolute top-3 left-3 flex items-center gap-2">
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${stream.status === "live" ? "bg-rose-500 text-white" : "bg-zinc-800 text-zinc-200"}`}>
                                {stream.status === "live" ? "LIVE" : "ENDED / VOD"}
                            </span>
                            <span className="px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] flex items-center gap-1">
                                <Eye className="w-3 h-3" /> {viewerCount}
                            </span>
                        </div>
                    </div>

                    <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h1 className="text-base font-bold text-white">{stream.title}</h1>
                            <p className="text-xs text-zinc-400">
                                @{stream.host?.username || "broadcaster"} · {canPublish ? "Publishing Audio/Video" : "Viewer"}
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleHeart}
                                className="px-3.5 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5"
                            >
                                <Heart className="w-3.5 h-3.5" /> {heartsCount}
                            </button>
                            {!isHost && stream.status === "live" && (
                                <button
                                    type="button"
                                    onClick={handleRequestCohost}
                                    className="px-3.5 py-2 rounded-lg bg-white/[0.06] border border-white/[0.1] text-white text-xs font-semibold flex items-center gap-1.5"
                                >
                                    <UserPlus className="w-3.5 h-3.5" /> Request Co-Host
                                </button>
                            )}
                            {isHost && stream.status === "live" && (
                                <button
                                    type="button"
                                    onClick={handleEndStream}
                                    className="px-3.5 py-2 rounded-lg bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
                                >
                                    <Power className="w-3.5 h-3.5" /> End Stream
                                </button>
                            )}
                        </div>
                    </div>

                    {isHost && cohostRequests.length > 0 && (
                        <div className="bg-[#111113]/80 border border-amber-500/30 rounded-xl p-4 space-y-2">
                            <p className="text-xs font-semibold text-amber-300">Co-Host Requests</p>
                            <div className="flex flex-wrap gap-2">
                                {cohostRequests.map((u) => (
                                    <button
                                        key={u._id}
                                        type="button"
                                        onClick={() => handleApproveCohost(u._id)}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-semibold"
                                    >
                                        Approve @{u.username || u.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Live Chat Rail */}
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl flex flex-col h-[520px]">
                    <div className="p-3.5 border-b border-white/[0.08] text-xs font-semibold text-white">Live Stream Chat</div>
                    {pinnedComment && (
                        <div className="p-2.5 bg-amber-500/10 border-b border-amber-500/25 text-xs flex items-start gap-2">
                            <Pin className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                            <span className="text-amber-100"><strong>@{pinnedComment.username}:</strong> {pinnedComment.text}</span>
                        </div>
                    )}
                    <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                        {comments.length === 0 ? (
                            <p className="text-xs text-zinc-500 text-center py-6">Say hello in live chat!</p>
                        ) : (
                            comments.map((c) => (
                                <div key={c.id} className="flex items-start justify-between gap-2 text-xs">
                                    <p className="text-zinc-200">
                                        <span className="font-semibold text-white">@{c.username}: </span>
                                        {c.text}
                                    </p>
                                    {isHost && (
                                        <button
                                            type="button"
                                            onClick={() => socket?.emit("stream:pin_comment", { streamId: id, comment: c })}
                                            className="text-zinc-500 hover:text-amber-300 flex-shrink-0"
                                            title="Pin comment"
                                        >
                                            <Pin className="w-3 h-3" />
                                        </button>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                    <form onSubmit={handleSendComment} className="p-3 border-t border-white/[0.08] flex gap-2">
                        <input
                            value={commentInput}
                            onChange={(e) => setCommentInput(e.target.value)}
                            placeholder="Send live comment..."
                            className="flex-1 px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                        />
                        <button type="submit" className="p-2 rounded-lg bg-white text-black">
                            <Send className="w-3.5 h-3.5" />
                        </button>
                    </form>
                </div>
            </div>
        </ModuleGuard>
    );
}
