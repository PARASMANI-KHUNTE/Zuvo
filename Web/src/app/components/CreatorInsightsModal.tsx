"use client";
import React, { useEffect, useState } from "react";
import { BarChart2, Bookmark, Clock, Eye, Heart, Loader2, MessageCircle, Repeat2, X } from "lucide-react";
import apiClient from "@/lib/api";

interface InsightsData {
    postId: string;
    title: string;
    postType: string;
    impressions: number;
    likesCount: number;
    commentsCount: number;
    repostsCount: number;
    savesCount: number;
    avgReadSeconds: number;
    engagementRate: number;
    saveRate: number;
}

export default function CreatorInsightsModal({ postId, onClose }: { postId: string; onClose: () => void }) {
    const [data, setData] = useState<InsightsData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        setLoading(true);
        apiClient
            .get(`/blogs/${postId}/insights`)
            .then((res) => {
                if (active && res.data?.success) setData(res.data.data);
            })
            .catch((err: any) => {
                if (active) setError(err?.response?.data?.message || "Could not load post insights");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [postId]);

    return (
        <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => {
                e.stopPropagation();
                onClose();
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md bg-zinc-900 border border-white/10 rounded-2xl p-5 space-y-4"
            >
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <div className="flex items-center gap-2">
                        <BarChart2 className="w-4 h-4 text-emerald-400" />
                        <h3 className="text-sm font-bold text-white">Creator Post Insights</h3>
                    </div>
                    <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {loading ? (
                    <div className="py-10 flex justify-center">
                        <Loader2 className="w-5 h-5 text-zinc-400 animate-spin" />
                    </div>
                ) : error || !data ? (
                    <p className="text-xs text-rose-400 text-center py-6">{error || "Unavailable"}</p>
                ) : (
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-2.5">
                            <MetricTile icon={<Eye className="w-3.5 h-3.5 text-sky-400" />} label="Impressions" value={data.impressions} />
                            <MetricTile icon={<Clock className="w-3.5 h-3.5 text-amber-400" />} label="Avg Read Time" value={`${data.avgReadSeconds}s`} />
                            <MetricTile icon={<Heart className="w-3.5 h-3.5 text-rose-400" />} label="Likes" value={data.likesCount} />
                            <MetricTile icon={<Bookmark className="w-3.5 h-3.5 text-emerald-400" />} label="Saves" value={data.savesCount} />
                            <MetricTile icon={<MessageCircle className="w-3.5 h-3.5 text-zinc-300" />} label="Comments" value={data.commentsCount} />
                            <MetricTile icon={<Repeat2 className="w-3.5 h-3.5 text-purple-400" />} label="Reposts" value={data.repostsCount} />
                        </div>
                        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between text-xs">
                            <span className="text-zinc-400">Engagement Rate</span>
                            <span className="font-bold text-emerald-400">{data.engagementRate}%</span>
                        </div>
                        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between text-xs">
                            <span className="text-zinc-400">Save Conversion Rate</span>
                            <span className="font-bold text-sky-400">{data.saveRate}%</span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function MetricTile({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
    return (
        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                {icon}
                <span>{label}</span>
            </div>
            <p className="text-lg font-bold text-white tabular-nums">{value}</p>
        </div>
    );
}
