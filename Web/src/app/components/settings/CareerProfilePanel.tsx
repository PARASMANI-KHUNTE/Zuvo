"use client";
import React, { useState, useRef } from "react";
import { Briefcase, Plus, Trash2, Upload, FileText, Loader2, Save, Award } from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { uploadMediaFile } from "@/lib/mediaUpload";
import { safeHref } from "@/lib/media";

export default function CareerProfilePanel() {
    const { user, setUser } = useAuth();
    const { toast } = useToast();
    const resumeInputRef = useRef<HTMLInputElement>(null);

    const prof = (user as any)?.professionalProfile || {};
    const [accountMode, setAccountMode] = useState<string>((user as any)?.accountMode || "standard");
    const [headline, setHeadline] = useState<string>(prof.headline || "");
    const [availability, setAvailability] = useState<string>(prof.availability || "none");
    const [resumeUrl, setResumeUrl] = useState<string>(prof.resumeUrl || "");
    const [skills, setSkills] = useState<{ name: string; endorsementsCount?: number }[]>(
        Array.isArray(prof.skills) ? prof.skills : []
    );
    const [skillInput, setSkillInput] = useState("");
    const [experience, setExperience] = useState<any[]>(Array.isArray(prof.experience) ? prof.experience : []);
    const [education, setEducation] = useState<any[]>(Array.isArray(prof.education) ? prof.education : []);
    const [portfolio, setPortfolio] = useState<any[]>(Array.isArray(prof.portfolio) ? prof.portfolio : []);
    const [uploadingResume, setUploadingResume] = useState(false);
    const [saving, setSaving] = useState(false);

    const handleAddSkill = () => {
        const clean = skillInput.trim();
        if (!clean) return;
        if (!skills.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
            setSkills([...skills, { name: clean, endorsementsCount: 0 }]);
        }
        setSkillInput("");
    };

    const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingResume(true);
        try {
            const uploaded = await uploadMediaFile(file);
            setResumeUrl(uploaded.url);
            toast("Resume uploaded. Click Save Career Profile to persist.", "info");
        } catch {
            toast("Failed to upload resume document.", "error");
        } finally {
            setUploadingResume(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await apiClient.put("/auth/profile", {
                accountMode,
                professionalProfile: {
                    headline,
                    availability,
                    resumeUrl,
                    skills: skills.map((s) => ({ name: s.name, endorsementsCount: s.endorsementsCount || 0 })),
                    experience: experience.filter((item) => item.title?.trim() && item.company?.trim()),
                    education: education.filter((item) => item.school?.trim() && item.degree?.trim()),
                    portfolio: portfolio.filter((item) => item.title?.trim() && item.url?.trim()),
                },
            });
            if (res.data?.success) {
                setUser(res.data.data);
                toast("Career profile saved!", "success");
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to save career profile", "error");
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={handleSave} className="space-y-6">
            <div className="bg-[#111113]/80 backdrop-blur-xl rounded-xl border border-white/[0.08] p-6 space-y-5">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <Briefcase className="w-5 h-5 text-emerald-400" />
                        <div>
                            <h2 className="text-sm font-semibold text-white">Individual Contributor &amp; Career Profile</h2>
                            <p className="text-xs text-zinc-400">Configure your professional portfolio, skills, resume, and hiring availability.</p>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-medium text-zinc-400">Account Mode</label>
                        <select
                            value={accountMode}
                            onChange={(e) => setAccountMode(e.target.value)}
                            className="w-full px-3 py-2.5 bg-zinc-900 border border-white/[0.1] rounded-lg text-xs text-white focus:outline-none focus:border-white/30"
                        >
                            <option value="standard">Standard Social</option>
                            <option value="creator">Creator</option>
                            <option value="contributor">Individual Contributor (Career)</option>
                        </select>
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-medium text-zinc-400">Availability Status</label>
                        <select
                            value={availability}
                            onChange={(e) => setAvailability(e.target.value)}
                            className="w-full px-3 py-2.5 bg-zinc-900 border border-white/[0.1] rounded-lg text-xs text-white focus:outline-none focus:border-white/30"
                        >
                            <option value="none">Not specified</option>
                            <option value="open_to_work">Open to Work</option>
                            <option value="freelancing">Available for Freelance</option>
                            <option value="hiring">Actively Hiring</option>
                        </select>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="text-[11px] font-medium text-zinc-400">Professional Headline</label>
                    <input
                        type="text"
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                        maxLength={160}
                        placeholder="e.g. Staff Distributed Systems Engineer • TypeScript & Go"
                        className="w-full px-3.5 py-2.5 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white focus:outline-none focus:border-white/30"
                    />
                </div>

                {/* Resume PDF */}
                <div className="space-y-2">
                    <label className="text-[11px] font-medium text-zinc-400">Resume / CV (PDF or URL)</label>
                    <div className="flex flex-wrap gap-2 items-center">
                        <input
                            type="text"
                            value={resumeUrl}
                            onChange={(e) => setResumeUrl(e.target.value)}
                            placeholder="https://... or upload PDF"
                            className="flex-1 min-w-[200px] px-3.5 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white focus:outline-none focus:border-white/30"
                        />
                        <input type="file" ref={resumeInputRef} hidden accept=".pdf,.doc,.docx" onChange={handleResumeUpload} />
                        <button
                            type="button"
                            onClick={() => resumeInputRef.current?.click()}
                            disabled={uploadingResume}
                            className="px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs text-white flex items-center gap-1.5"
                        >
                            {uploadingResume ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                            Upload PDF
                        </button>
                        {resumeUrl && (
                            <a href={safeHref(resumeUrl)} target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-lg bg-emerald-500/10 text-emerald-400 text-xs flex items-center gap-1">
                                <FileText className="w-3.5 h-3.5" /> View CV
                            </a>
                        )}
                    </div>
                </div>

                {/* Skills */}
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <label className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-400" /> Verified Skills
                    </label>
                    <div className="flex gap-2">
                        <input
                            type="text"
                            value={skillInput}
                            onChange={(e) => setSkillInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleAddSkill();
                                }
                            }}
                            placeholder="Add skill (e.g. React, Kubernetes, System Design)"
                            className="flex-1 px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                        />
                        <button type="button" onClick={handleAddSkill} className="px-3 py-2 rounded-lg bg-white text-black text-xs font-semibold">
                            Add
                        </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {skills.map((s) => (
                            <span key={s.name} className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-200 flex items-center gap-1.5">
                                {s.name}
                                {s.endorsementsCount ? <span className="text-[10px] text-emerald-400">+{s.endorsementsCount}</span> : null}
                                <button type="button" onClick={() => setSkills(skills.filter((item) => item.name !== s.name))} className="text-zinc-500 hover:text-rose-400">
                                    ×
                                </button>
                            </span>
                        ))}
                    </div>
                </div>

                {/* Experience */}
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-white">Experience</label>
                        <button
                            type="button"
                            onClick={() => setExperience([...experience, { title: "", company: "", period: "", description: "" }])}
                            className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Role
                        </button>
                    </div>
                    {experience.map((exp, idx) => (
                        <div key={idx} className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07] space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input
                                    placeholder="Role Title"
                                    value={exp.title || ""}
                                    onChange={(e) => {
                                        const next = [...experience];
                                        next[idx] = { ...next[idx], title: e.target.value };
                                        setExperience(next);
                                    }}
                                    className="px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                                />
                                <input
                                    placeholder="Company"
                                    value={exp.company || ""}
                                    onChange={(e) => {
                                        const next = [...experience];
                                        next[idx] = { ...next[idx], company: e.target.value };
                                        setExperience(next);
                                    }}
                                    className="px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                                />
                                <div className="flex gap-1">
                                    <input
                                        placeholder="2022 - Present"
                                        value={exp.period || ""}
                                        onChange={(e) => {
                                            const next = [...experience];
                                            next[idx] = { ...next[idx], period: e.target.value };
                                            setExperience(next);
                                        }}
                                        className="flex-1 px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                                    />
                                    <button type="button" onClick={() => setExperience(experience.filter((_, i) => i !== idx))} className="p-1.5 text-zinc-500 hover:text-rose-400">
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Education */}
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-white">Education</label>
                        <button
                            type="button"
                            onClick={() => setEducation([...education, { school: "", degree: "", year: "" }])}
                            className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Education
                        </button>
                    </div>
                    {education.map((edu, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
                            <input
                                placeholder="Institution"
                                value={edu.school || ""}
                                onChange={(e) => {
                                    const next = [...education];
                                    next[idx] = { ...next[idx], school: e.target.value };
                                    setEducation(next);
                                }}
                                className="px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                            />
                            <input
                                placeholder="Degree / Major"
                                value={edu.degree || ""}
                                onChange={(e) => {
                                    const next = [...education];
                                    next[idx] = { ...next[idx], degree: e.target.value };
                                    setEducation(next);
                                }}
                                className="px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                            />
                            <div className="flex gap-1">
                                <input
                                    placeholder="Year"
                                    value={edu.year || ""}
                                    onChange={(e) => {
                                        const next = [...education];
                                        next[idx] = { ...next[idx], year: e.target.value };
                                        setEducation(next);
                                    }}
                                    className="flex-1 px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                                />
                                <button type="button" onClick={() => setEducation(education.filter((_, i) => i !== idx))} className="p-1.5 text-zinc-500 hover:text-rose-400">
                                    <Trash2 className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Portfolio Showcase */}
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-white">Portfolio Projects</label>
                        <button
                            type="button"
                            onClick={() => setPortfolio([...portfolio, { title: "", url: "", description: "" }])}
                            className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Project
                        </button>
                    </div>
                    {portfolio.map((proj, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
                            <input
                                placeholder="Project Title"
                                value={proj.title || ""}
                                onChange={(e) => {
                                    const next = [...portfolio];
                                    next[idx] = { ...next[idx], title: e.target.value };
                                    setPortfolio(next);
                                }}
                                className="px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                            />
                            <input
                                placeholder="https://github.com/..."
                                value={proj.url || ""}
                                onChange={(e) => {
                                    const next = [...portfolio];
                                    next[idx] = { ...next[idx], url: e.target.value };
                                    setPortfolio(next);
                                }}
                                className="px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                            />
                            <div className="flex gap-1">
                                <input
                                    placeholder="Short summary"
                                    value={proj.description || ""}
                                    onChange={(e) => {
                                        const next = [...portfolio];
                                        next[idx] = { ...next[idx], description: e.target.value };
                                        setPortfolio(next);
                                    }}
                                    className="flex-1 px-2.5 py-1.5 bg-white/[0.04] border border-white/[0.08] rounded text-xs text-white"
                                />
                                <button type="button" onClick={() => setPortfolio(portfolio.filter((_, i) => i !== idx))} className="p-1.5 text-zinc-500 hover:text-rose-400">
                                    <Trash2 className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="pt-3 flex justify-end">
                    <button
                        type="submit"
                        disabled={saving}
                        className="px-5 py-2.5 rounded-lg bg-white text-black font-semibold text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 disabled:opacity-50"
                    >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        Save Career Profile
                    </button>
                </div>
            </div>
        </form>
    );
}
