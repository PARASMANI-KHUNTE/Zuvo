"use client";
import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

interface VoiceNotePlayerProps {
    url: string;
    durationSec?: number;
    waveform?: number[];
    isMe?: boolean;
}

function formatDuration(sec: number) {
    const clean = Math.max(0, Math.round(sec));
    const mins = Math.floor(clean / 60);
    const rem = clean % 60;
    return `${mins}:${rem < 10 ? "0" : ""}${rem}`;
}

export default function VoiceNotePlayer({ url, durationSec = 0, waveform, isMe }: VoiceNotePlayerProps) {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [totalSec, setTotalSec] = useState(durationSec);

    const bars =
        waveform && waveform.length >= 6
            ? waveform.slice(0, 20)
            : [0.35, 0.7, 0.45, 0.9, 0.6, 0.4, 0.85, 0.55, 0.75, 0.35, 0.65, 0.5, 0.8, 0.45];

    useEffect(() => {
        const audio = new Audio(url);
        audioRef.current = audio;

        const onTime = () => {
            if (audio.duration && Number.isFinite(audio.duration)) {
                setTotalSec(audio.duration);
                setProgress(audio.currentTime / audio.duration);
            }
        };
        const onEnded = () => {
            setPlaying(false);
            setProgress(0);
        };
        const onLoaded = () => {
            if (audio.duration && Number.isFinite(audio.duration)) {
                setTotalSec(audio.duration);
            }
        };

        audio.addEventListener("timeupdate", onTime);
        audio.addEventListener("ended", onEnded);
        audio.addEventListener("loadedmetadata", onLoaded);
        return () => {
            audio.pause();
            audio.removeEventListener("timeupdate", onTime);
            audio.removeEventListener("ended", onEnded);
            audio.removeEventListener("loadedmetadata", onLoaded);
        };
    }, [url]);

    const togglePlay = () => {
        const audio = audioRef.current;
        if (!audio) return;
        if (playing) {
            audio.pause();
            setPlaying(false);
        } else {
            audio.play().catch(() => {});
            setPlaying(true);
        }
    };

    return (
        <div className="flex items-center gap-2.5 min-w-[180px] py-0.5">
            <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "Pause voice note" : "Play voice note"}
                className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95 ${
                    isMe ? "bg-zinc-900 text-white" : "bg-white text-zinc-950"
                }`}
            >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
            <div className="flex items-center gap-0.5 flex-1 h-7">
                {bars.map((v, i) => {
                    const filled = i / bars.length <= progress;
                    return (
                        <span
                            key={i}
                            className="flex-1 rounded-full transition-opacity"
                            style={{
                                height: `${Math.max(22, Math.round(v * 100))}%`,
                                backgroundColor: "currentColor",
                                opacity: filled ? 0.95 : 0.32,
                            }}
                        />
                    );
                })}
            </div>
            <span className="text-[10px] font-mono opacity-80 flex-shrink-0">
                {formatDuration(totalSec || durationSec)}
            </span>
        </div>
    );
}
