"use client";
import React, { useCallback, useEffect, useState } from "react";
import { Briefcase, MapPin, Building2, CheckCircle2, Loader2, Send } from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function JobsPage() {
    const { user } = useAuth();
    const { toast } = useToast();

    const [jobs, setJobs] = useState<any[]>([]);
    const [myApps, setMyApps] = useState<any[]>([]);
    const [tab, setTab] = useState<"browse" | "applied">("browse");
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState("");
    const [workplaceFilter, setWorkplaceFilter] = useState("");
    const [applyingJob, setApplyingJob] = useState<any | null>(null);
    const [coverNote, setCoverNote] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const loadJobs = useCallback(async (query = q, wp = workplaceFilter) => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (query.trim()) params.set("q", query.trim());
            if (wp) params.set("workplaceType", wp);
            const [jobsRes, appsRes] = await Promise.allSettled([
                apiClient.get(`/jobs?${params.toString()}`),
                user ? apiClient.get("/jobs/applications/mine") : Promise.resolve({ data: { data: [] } }),
            ]);
            if (jobsRes.status === "fulfilled") setJobs(jobsRes.value.data?.data || []);
            if (appsRes.status === "fulfilled") setMyApps(appsRes.value.data?.data || []);
        } finally {
            setLoading(false);
        }
    }, [user, q, workplaceFilter]);

    useEffect(() => {
        loadJobs();
    }, [loadJobs]);

    const handleEasyApply = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!applyingJob) return;
        setSubmitting(true);
        try {
            const res = await apiClient.post(`/jobs/${applyingJob._id}/apply`, { coverNote });
            if (res.data?.success) {
                toast("Easy Apply submitted!", "success");
                setApplyingJob(null);
                setCoverNote("");
                loadJobs();
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to apply", "error");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <ModuleGuard moduleId="jobs">
            <div className="w-full max-w-4xl mx-auto space-y-6">
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                            <Briefcase className="w-5 h-5" />
                        </div>
                        <div>
                            <h1 className="text-base font-semibold text-white">Zuvo Jobs &amp; Opportunities</h1>
                            <p className="text-xs text-zinc-400">1-Click Easy Apply using your Individual Contributor career profile &amp; CV.</p>
                        </div>
                    </div>
                    {user && (
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setTab("browse")}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === "browse" ? "bg-white text-black" : "bg-white/[0.05] text-zinc-400"}`}
                            >
                                Browse ({jobs.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setTab("applied")}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === "applied" ? "bg-white text-black" : "bg-white/[0.05] text-zinc-400"}`}
                            >
                                My Applications ({myApps.length})
                            </button>
                        </div>
                    )}
                </div>

                {tab === "browse" && (
                    <>
                        <div className="flex flex-wrap gap-2">
                            <input
                                value={q}
                                onChange={(e) => {
                                    setQ(e.target.value);
                                    loadJobs(e.target.value, workplaceFilter);
                                }}
                                placeholder="Search title, skill, or description..."
                                className="flex-1 min-w-[200px] px-3.5 py-2 bg-[#111113] border border-white/[0.08] rounded-xl text-xs text-white"
                            />
                            <select
                                value={workplaceFilter}
                                onChange={(e) => {
                                    setWorkplaceFilter(e.target.value);
                                    loadJobs(q, e.target.value);
                                }}
                                className="px-3 py-2 bg-[#111113] border border-white/[0.08] rounded-xl text-xs text-white"
                            >
                                <option value="">All Workplaces</option>
                                <option value="remote">Remote</option>
                                <option value="hybrid">Hybrid</option>
                                <option value="onsite">On-site</option>
                            </select>
                        </div>

                        {loading ? (
                            <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>
                        ) : jobs.length === 0 ? (
                            <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-10 text-center text-xs text-zinc-500">
                                No open job postings match your filter yet.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {jobs.map((job) => (
                                    <div key={job._id} className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
                                        <div className="space-y-1.5 flex-1 min-w-[220px]">
                                            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                                                <Building2 className="w-3.5 h-3.5 text-sky-400" />
                                                <span>{job.organization?.name || "Organization"}</span>
                                                <span>·</span>
                                                <span className="capitalize">{job.workplaceType}</span>
                                                <span>·</span>
                                                <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" /> {job.location}</span>
                                            </div>
                                            <h2 className="text-sm font-semibold text-white">{job.title}</h2>
                                            <p className="text-xs text-zinc-400 line-clamp-2">{job.description}</p>
                                        </div>
                                        {user && (
                                            job.hasApplied ? (
                                                <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1">
                                                    <CheckCircle2 className="w-3.5 h-3.5" /> Applied
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setApplyingJob(job)}
                                                    className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 flex items-center gap-1.5"
                                                >
                                                    <Send className="w-3.5 h-3.5" /> Easy Apply
                                                </button>
                                            )
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}

                {tab === "applied" && (
                    <div className="space-y-3">
                        {myApps.length === 0 ? (
                            <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-10 text-center text-xs text-zinc-500">
                                You haven&apos;t applied to any roles yet.
                            </div>
                        ) : (
                            myApps.map((app) => (
                                <div key={app._id} className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-4 flex items-center justify-between">
                                    <div>
                                        <p className="text-sm font-semibold text-white">{app.job?.title || "Job Role"}</p>
                                        <p className="text-xs text-zinc-400">{app.headline || "Submitted with Career Profile"}</p>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-white/[0.08] text-xs text-white capitalize font-semibold">
                                        {app.status}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                )}

                {applyingJob && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
                        <form onSubmit={handleEasyApply} className="w-full max-w-md bg-[#111113] border border-white/[0.12] rounded-2xl p-5 space-y-4">
                            <h3 className="text-sm font-bold text-white">Easy Apply · {applyingJob.title}</h3>
                            <p className="text-xs text-zinc-400">
                                Your Career Profile headline &amp; Resume CV will be attached automatically.
                            </p>
                            <textarea
                                rows={3}
                                value={coverNote}
                                onChange={(e) => setCoverNote(e.target.value)}
                                placeholder="Optional cover note for the recruiter..."
                                className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setApplyingJob(null)} className="px-3 py-1.5 text-xs text-zinc-400">Cancel</button>
                                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold">
                                    {submitting ? "Sending..." : "Submit Application"}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </ModuleGuard>
    );
}
