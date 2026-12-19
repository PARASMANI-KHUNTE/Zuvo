"use client";
import React, { useEffect, useState } from "react";
import { Award, Briefcase, GraduationCap, ExternalLink, FileText, MessageSquareQuote, ThumbsUp, Trash2, Loader2 } from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { safeHref } from "@/lib/media";

interface CareerProfileTabProps {
    profileUser: any;
    isOwnProfile: boolean;
}

export default function CareerProfileTab({ profileUser, isOwnProfile }: CareerProfileTabProps) {
    const { user: viewer } = useAuth();
    const { toast } = useToast();
    const targetUserId = profileUser?._id || profileUser?.id;
    const prof = profileUser?.professionalProfile || {};

    const [endorsements, setEndorsements] = useState<any[]>([]);
    const [recommendations, setRecommendations] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [endorsingSkill, setEndorsingSkill] = useState<string | null>(null);

    const [recContent, setRecContent] = useState("");
    const [recRelation, setRecRelation] = useState("Worked together");
    const [submittingRec, setSubmittingRec] = useState(false);

    useEffect(() => {
        if (!targetUserId) return;
        let cancelled = false;
        const load = async () => {
            setLoading(true);
            try {
                const [endRes, recRes] = await Promise.allSettled([
                    apiClient.get(`/interactions/endorsements/${targetUserId}`),
                    apiClient.get(`/interactions/recommendations/${targetUserId}`),
                ]);
                if (!cancelled && endRes.status === "fulfilled") {
                    setEndorsements(endRes.value.data?.data || []);
                }
                if (!cancelled && recRes.status === "fulfilled") {
                    setRecommendations(recRes.value.data?.data || []);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        load();
        return () => { cancelled = true; };
    }, [targetUserId]);

    const handleEndorse = async (skillName: string) => {
        if (!viewer) {
            toast("Sign in to endorse skills", "info");
            return;
        }
        setEndorsingSkill(skillName);
        try {
            const res = await apiClient.post("/interactions/endorse", {
                targetUserId,
                skill: skillName,
            });
            if (res.data?.success) {
                const { endorsed, endorsementsCount, skill } = res.data.data;
                setEndorsements((prev) => {
                    const idx = prev.findIndex((e) => e.skill === skill);
                    if (idx >= 0) {
                        const copy = [...prev];
                        copy[idx] = { ...copy[idx], count: endorsementsCount, viewerEndorsed: endorsed };
                        return copy;
                    }
                    return [...prev, { skill, count: endorsementsCount, viewerEndorsed: endorsed, endorsers: [] }];
                });
                toast(endorsed ? `Endorsed ${skillName}` : `Removed endorsement for ${skillName}`, "success");
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not endorse skill", "error");
        } finally {
            setEndorsingSkill(null);
        }
    };

    const handleSubmitRecommendation = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!recContent.trim() || recContent.trim().length < 10) {
            toast("Recommendation must be at least 10 characters", "error");
            return;
        }
        setSubmittingRec(true);
        try {
            const res = await apiClient.post("/interactions/recommendations", {
                recipientId: targetUserId,
                relationship: recRelation,
                content: recContent.trim(),
            });
            if (res.data?.success) {
                const reload = await apiClient.get(`/interactions/recommendations/${targetUserId}`);
                setRecommendations(reload.data?.data || []);
                setRecContent("");
                toast("Recommendation posted!", "success");
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to post recommendation", "error");
        } finally {
            setSubmittingRec(false);
        }
    };

    const handleDeleteRec = async (id: string) => {
        try {
            await apiClient.delete(`/interactions/recommendations/${id}`);
            setRecommendations((prev) => prev.filter((r) => r._id !== id));
            toast("Recommendation removed", "info");
        } catch {
            toast("Could not delete recommendation", "error");
        }
    };

    const mergedSkills = (Array.isArray(prof.skills) ? prof.skills : []).map((s: any) => {
        const key = String(s.name || "").toLowerCase();
        const found = endorsements.find((e) => e.skill === key);
        return {
            name: s.name,
            count: found ? found.count : s.endorsementsCount || 0,
            viewerEndorsed: Boolean(found?.viewerEndorsed),
        };
    });

    if (loading) {
        return (
            <div className="flex justify-center py-10">
                <Loader2 className="w-6 h-6 text-zinc-400 animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* Availability & Resume Banner */}
            {(prof.headline || (prof.availability && prof.availability !== "none") || prof.resumeUrl) && (
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            {prof.availability && prof.availability !== "none" && (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 mb-1.5">
                                    {prof.availability.replace(/_/g, " ").toUpperCase()}
                                </span>
                            )}
                            {prof.headline && <h3 className="text-sm font-semibold text-white">{prof.headline}</h3>}
                        </div>
                        {prof.resumeUrl && (
                            <a
                                href={safeHref(prof.resumeUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 flex items-center gap-1.5"
                            >
                                <FileText className="w-3.5 h-3.5" /> Resume / CV
                            </a>
                        )}
                    </div>
                </div>
            )}

            {/* Skills & Endorsements */}
            <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-amber-400" /> Skills &amp; Endorsements
                </h4>
                {mergedSkills.length === 0 ? (
                    <p className="text-xs text-zinc-500">No skills added yet.</p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {mergedSkills.map((sk: any) => (
                            <div
                                key={sk.name}
                                className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs"
                            >
                                <span className="text-white font-medium">{sk.name}</span>
                                <span className="text-[11px] text-zinc-400 font-semibold">{sk.count}</span>
                                {!isOwnProfile && (
                                    <button
                                        type="button"
                                        disabled={endorsingSkill === sk.name}
                                        onClick={() => handleEndorse(sk.name)}
                                        className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-semibold flex items-center gap-1 transition-colors ${
                                            sk.viewerEndorsed
                                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                                : "bg-white/[0.08] text-zinc-200 hover:bg-white/[0.15]"
                                        }`}
                                    >
                                        <ThumbsUp className="w-2.5 h-2.5" />
                                        {sk.viewerEndorsed ? "Endorsed" : "Endorse"}
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Experience */}
            {Array.isArray(prof.experience) && prof.experience.length > 0 && (
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                        <Briefcase className="w-3.5 h-3.5 text-sky-400" /> Experience
                    </h4>
                    <div className="space-y-3">
                        {prof.experience.map((exp: any, i: number) => (
                            <div key={i} className="border-l-2 border-white/10 pl-3.5 space-y-0.5">
                                <p className="text-xs font-semibold text-white">{exp.title}</p>
                                <p className="text-[11px] text-zinc-400">{exp.company} {exp.period ? `· ${exp.period}` : ""}</p>
                                {exp.description && <p className="text-xs text-zinc-500 pt-1">{exp.description}</p>}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Education */}
            {Array.isArray(prof.education) && prof.education.length > 0 && (
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                        <GraduationCap className="w-3.5 h-3.5 text-purple-400" /> Education
                    </h4>
                    <div className="space-y-2.5">
                        {prof.education.map((edu: any, i: number) => (
                            <div key={i} className="flex items-center justify-between text-xs">
                                <div>
                                    <p className="font-semibold text-white">{edu.school}</p>
                                    <p className="text-zinc-400 text-[11px]">{edu.degree}</p>
                                </div>
                                {edu.year && <span className="text-zinc-500 text-[11px]">{edu.year}</span>}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Portfolio */}
            {Array.isArray(prof.portfolio) && prof.portfolio.length > 0 && (
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Portfolio &amp; Case Studies</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {prof.portfolio.map((proj: any, i: number) => (
                            <a
                                key={i}
                                href={safeHref(proj.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-3.5 rounded-lg bg-white/[0.03] border border-white/[0.08] hover:border-white/20 transition-colors space-y-1 block"
                            >
                                <div className="flex items-center justify-between">
                                    <p className="text-xs font-semibold text-white">{proj.title}</p>
                                    <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
                                </div>
                                {proj.description && <p className="text-[11px] text-zinc-400">{proj.description}</p>}
                            </a>
                        ))}
                    </div>
                </div>
            )}

            {/* Written Recommendations */}
            <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <MessageSquareQuote className="w-3.5 h-3.5 text-emerald-400" /> Recommendations ({recommendations.length})
                </h4>

                {!isOwnProfile && viewer && (
                    <form onSubmit={handleSubmitRecommendation} className="space-y-2 p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                        <input
                            type="text"
                            value={recRelation}
                            onChange={(e) => setRecRelation(e.target.value)}
                            placeholder="Relationship (e.g. Managed directly, Collaborated on API)"
                            className="w-full px-3 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                        />
                        <textarea
                            rows={2}
                            value={recContent}
                            onChange={(e) => setRecContent(e.target.value)}
                            placeholder={`Write a recommendation for @${profileUser?.username}...`}
                            className="w-full px-3 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                        />
                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={submittingRec}
                                className="px-3.5 py-1.5 rounded-lg bg-white text-black text-[11px] font-semibold hover:bg-zinc-200 disabled:opacity-50"
                            >
                                {submittingRec ? "Posting..." : "Post Recommendation"}
                            </button>
                        </div>
                    </form>
                )}

                {recommendations.length === 0 ? (
                    <p className="text-xs text-zinc-500">No written recommendations yet.</p>
                ) : (
                    <div className="space-y-3">
                        {recommendations.map((rec: any) => {
                            const viewerId = (viewer?._id || viewer?.id || "").toString();
                            const canDelete = viewerId && (rec.authorId === viewerId || isOwnProfile);
                            return (
                                <div key={rec._id} className="p-3.5 rounded-lg bg-white/[0.03] border border-white/[0.07] space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold text-white">
                                            {rec.author?.name || "Zuvo Member"} <span className="text-zinc-500 font-normal">· {rec.relationship}</span>
                                        </span>
                                        {canDelete && (
                                            <button type="button" onClick={() => handleDeleteRec(rec._id)} className="text-zinc-500 hover:text-rose-400">
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                    <p className="text-xs text-zinc-300 leading-relaxed">&ldquo;{rec.content}&rdquo;</p>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
