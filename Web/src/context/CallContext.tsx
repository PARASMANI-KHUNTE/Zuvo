"use client";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, MonitorUp } from "lucide-react";
import { Room, RoomEvent, Track } from "livekit-client";
import apiClient from "@/lib/api";
import { useSocket } from "@/context/SocketContext";
import { useToast } from "@/context/ToastContext";

interface ActiveCallState {
    callId: string;
    conversationId: string;
    callType: "audio" | "video";
    roomName: string;
    token: string;
    livekitUrl: string;
    peerLabel: string;
    status: "ringing" | "active";
}

interface IncomingCallState {
    callId: string;
    conversationId: string;
    callType: "audio" | "video";
    roomName: string;
    callerName: string;
}

interface CallContextValue {
    activeCall: ActiveCallState | null;
    incomingCall: IncomingCallState | null;
    startCall: (conversationId: string, callType: "audio" | "video", peerLabel?: string) => Promise<void>;
    endActiveCall: () => Promise<void>;
}

const CallContext = createContext<CallContextValue>({
    activeCall: null,
    incomingCall: null,
    startCall: async () => {},
    endActiveCall: async () => {},
});

export const useCall = () => useContext(CallContext);

export function CallProvider({ children }: { children: React.ReactNode }) {
    const { socket } = useSocket();
    const { toast } = useToast();

    const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
    const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null);
    const [micEnabled, setMicEnabled] = useState(true);
    const [camEnabled, setCamEnabled] = useState(true);
    const [screenSharing, setScreenSharing] = useState(false);
    const [remoteParticipants, setRemoteParticipants] = useState<string[]>([]);

    const roomRef = useRef<Room | null>(null);
    const remoteVideoRef = useRef<HTMLDivElement>(null);

    const cleanupLiveKitRoom = useCallback(() => {
        if (roomRef.current) {
            try {
                roomRef.current.disconnect();
            } catch {
                // ignore
            }
            roomRef.current = null;
        }
        setRemoteParticipants([]);
        setScreenSharing(false);
    }, []);

    const connectToLiveKit = useCallback(async (url: string, token: string, callType: "audio" | "video") => {
        cleanupLiveKitRoom();
        try {
            const room = new Room();
            roomRef.current = room;

            const syncParticipants = () => {
                setRemoteParticipants(
                    Array.from(room.remoteParticipants.values()).map((p) => p.name || p.identity)
                );
            };

            room.on(RoomEvent.ParticipantConnected, syncParticipants);
            room.on(RoomEvent.ParticipantDisconnected, syncParticipants);
            room.on(RoomEvent.TrackSubscribed, (track) => {
                if (track.kind === Track.Kind.Video || track.kind === Track.Kind.Audio) {
                    const el = track.attach();
                    el.className = track.kind === Track.Kind.Video ? "w-full h-full object-cover rounded-xl" : "hidden";
                    if (remoteVideoRef.current) {
                        remoteVideoRef.current.appendChild(el);
                    }
                }
            });
            room.on(RoomEvent.TrackUnsubscribed, (track) => {
                track.detach().forEach((el) => el.remove());
            });

            await room.connect(url, token);
            await room.localParticipant.setMicrophoneEnabled(true);
            setMicEnabled(true);
            if (callType === "video") {
                await room.localParticipant.setCameraEnabled(true);
                setCamEnabled(true);
            } else {
                setCamEnabled(false);
            }
            syncParticipants();
        } catch {
            // Signaling session continues cleanly even if SFU media node is offline in dev
        }
    }, [cleanupLiveKitRoom]);

    useEffect(() => {
        if (!socket) return;

        const onRinging = (payload: any) => {
            setIncomingCall({
                callId: payload.callId,
                conversationId: payload.conversationId,
                callType: payload.callType === "video" ? "video" : "audio",
                roomName: payload.roomName,
                callerName: payload.caller?.name || payload.caller?.username || "Incoming Call",
            });
        };

        const onAccepted = () => {
            setActiveCall((prev) => (prev ? { ...prev, status: "active" } : prev));
        };

        const onEnded = (payload: any) => {
            setIncomingCall((prev) => (prev?.callId === payload?.callId ? null : prev));
            setActiveCall((prev) => {
                if (prev && prev.callId === payload?.callId) {
                    cleanupLiveKitRoom();
                    return null;
                }
                return prev;
            });
        };

        socket.on("call:ringing", onRinging);
        socket.on("call:accepted", onAccepted);
        socket.on("call:ended", onEnded);
        return () => {
            socket.off("call:ringing", onRinging);
            socket.off("call:accepted", onAccepted);
            socket.off("call:ended", onEnded);
        };
    }, [socket, cleanupLiveKitRoom]);

    const startCall = async (conversationId: string, callType: "audio" | "video", peerLabel = "Chat Call") => {
        try {
            const res = await apiClient.post("/calls/initiate", { conversationId, callType });
            const data = res.data?.data;
            if (!data?.call) return;
            const nextState: ActiveCallState = {
                callId: data.call._id,
                conversationId,
                callType,
                roomName: data.call.roomName,
                token: data.token,
                livekitUrl: data.livekitUrl,
                peerLabel,
                status: "ringing",
            };
            setActiveCall(nextState);
            await connectToLiveKit(data.livekitUrl, data.token, callType);
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to initiate call", "error");
        }
    };

    const acceptIncomingCall = async () => {
        if (!incomingCall) return;
        const target = incomingCall;
        setIncomingCall(null);
        try {
            const res = await apiClient.post(`/calls/${target.callId}/accept`);
            const data = res.data?.data;
            if (!data?.call) return;
            setActiveCall({
                callId: target.callId,
                conversationId: target.conversationId,
                callType: target.callType,
                roomName: target.roomName,
                token: data.token,
                livekitUrl: data.livekitUrl,
                peerLabel: target.callerName,
                status: "active",
            });
            await connectToLiveKit(data.livekitUrl, data.token, target.callType);
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not join call", "error");
        }
    };

    const declineIncomingCall = async () => {
        if (!incomingCall) return;
        const cid = incomingCall.callId;
        setIncomingCall(null);
        await apiClient.post(`/calls/${cid}/end`, { reason: "declined" }).catch(() => null);
    };

    const endActiveCall = async () => {
        if (!activeCall) return;
        const cid = activeCall.callId;
        setActiveCall(null);
        cleanupLiveKitRoom();
        await apiClient.post(`/calls/${cid}/end`, { reason: "ended" }).catch(() => null);
    };

    const toggleMic = async () => {
        const next = !micEnabled;
        setMicEnabled(next);
        if (roomRef.current?.localParticipant) {
            await roomRef.current.localParticipant.setMicrophoneEnabled(next).catch(() => null);
        }
    };

    const toggleCam = async () => {
        const next = !camEnabled;
        setCamEnabled(next);
        if (roomRef.current?.localParticipant) {
            await roomRef.current.localParticipant.setCameraEnabled(next).catch(() => null);
        }
    };

    const toggleScreenShare = async () => {
        const next = !screenSharing;
        setScreenSharing(next);
        if (roomRef.current?.localParticipant) {
            await roomRef.current.localParticipant.setScreenShareEnabled(next).catch(() => setScreenSharing(false));
        }
    };

    return (
        <CallContext.Provider value={{ activeCall, incomingCall, startCall, endActiveCall }}>
            {children}

            {/* Incoming Call Ringing Toast */}
            {incomingCall && (
                <div className="fixed bottom-6 right-6 z-[110] w-80 bg-[#111113] border border-emerald-500/40 rounded-2xl p-4 shadow-2xl space-y-3">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-full bg-emerald-500/20 text-emerald-400 animate-pulse">
                            {incomingCall.callType === "video" ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
                        </div>
                        <div>
                            <p className="text-xs font-bold text-white">{incomingCall.callerName}</p>
                            <p className="text-[11px] text-emerald-300">Incoming {incomingCall.callType} call...</p>
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={declineIncomingCall}
                            className="flex-1 py-2 rounded-xl bg-rose-500/20 text-rose-300 text-xs font-semibold hover:bg-rose-500/30"
                        >
                            Decline
                        </button>
                        <button
                            type="button"
                            onClick={acceptIncomingCall}
                            className="flex-1 py-2 rounded-xl bg-emerald-500 text-black text-xs font-semibold hover:bg-emerald-400"
                        >
                            Accept
                        </button>
                    </div>
                </div>
            )}

            {/* Active Call HUD */}
            {activeCall && (
                <div className="fixed bottom-6 right-6 z-[110] w-80 bg-[#111113] border border-white/[0.14] rounded-2xl p-4 shadow-2xl space-y-3">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-xs font-bold text-white">{activeCall.peerLabel}</p>
                            <p className="text-[11px] text-emerald-400 capitalize">
                                {activeCall.callType} · {activeCall.status}
                                {remoteParticipants.length > 0 ? ` (${remoteParticipants.length + 1} connected)` : ""}
                            </p>
                        </div>
                    </div>

                    <div ref={remoteVideoRef} className={activeCall.callType === "video" ? "w-full h-36 bg-zinc-900 rounded-xl overflow-hidden flex items-center justify-center text-xs text-zinc-500" : "hidden"}>
                        {remoteParticipants.length === 0 && <span>Waiting for media stream...</span>}
                    </div>

                    <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={toggleMic}
                            className={`p-2.5 rounded-full border ${micEnabled ? "bg-white/[0.08] border-white/15 text-white" : "bg-rose-500/20 border-rose-500/40 text-rose-300"}`}
                            title="Mute/Unmute"
                        >
                            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                        </button>
                        {activeCall.callType === "video" && (
                            <>
                                <button
                                    type="button"
                                    onClick={toggleCam}
                                    className={`p-2.5 rounded-full border ${camEnabled ? "bg-white/[0.08] border-white/15 text-white" : "bg-rose-500/20 border-rose-500/40 text-rose-300"}`}
                                    title="Camera On/Off"
                                >
                                    {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                                </button>
                                <button
                                    type="button"
                                    onClick={toggleScreenShare}
                                    className={`p-2.5 rounded-full border ${screenSharing ? "bg-emerald-500/25 border-emerald-500 text-emerald-300" : "bg-white/[0.08] border-white/15 text-white"}`}
                                    title="Share Screen"
                                >
                                    <MonitorUp className="w-4 h-4" />
                                </button>
                            </>
                        )}
                        <button
                            type="button"
                            onClick={endActiveCall}
                            className="p-2.5 rounded-full bg-rose-500 text-white hover:bg-rose-600"
                            title="End Call"
                        >
                            <PhoneOff className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}
        </CallContext.Provider>
    );
}
