"use client";
import React from "react";

export default function PostSkeleton({ count = 3 }: { count?: number }) {
    return (
        <div className="space-y-4">
            {Array.from({ length: count }).map((_, idx) => (
                <div
                    key={idx}
                    className="bg-zinc-900/40 border border-white/[0.06] rounded-2xl p-5 animate-pulse space-y-3"
                >
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-zinc-800" />
                        <div className="space-y-1.5 flex-1">
                            <div className="h-3 w-32 bg-zinc-800 rounded" />
                            <div className="h-2.5 w-20 bg-zinc-800/70 rounded" />
                        </div>
                    </div>
                    <div className="h-4 w-3/4 bg-zinc-800 rounded" />
                    <div className="h-3 w-full bg-zinc-800/70 rounded" />
                    <div className="h-3 w-5/6 bg-zinc-800/70 rounded" />
                </div>
            ))}
        </div>
    );
}
