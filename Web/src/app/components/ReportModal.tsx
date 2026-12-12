"use client";
import React, { useEffect, useState } from "react";
import { Flag, X, Loader2 } from "lucide-react";
import apiClient from "@/lib/api";
import { useToast } from "@/context/ToastContext";

export type ReportReason = "spam" | "harassment" | "hate_speech" | "misinformation" | "nsfw" | "other";

export const REPORT_REASONS: Array<{ value: ReportReason; label: string; description: string }> = [
    { value: "spam", label: "Spam or misleading", description: "Unsolicited promotion, repetitive links, or scam" },
    { value: "harassment", label: "Harassment or abuse", description: "Targeted insults, bullying, or intimidation" },
    { value: "hate_speech", label: "Hate speech", description: "Attacks based on protected characteristics" },
    { value: "misinformation", label: "Misinformation", description: "Verifiably false or harmful claims" },
    { value: "nsfw", label: "NSFW or graphic", description: "Adult, explicit, or violent imagery" },
    { value: "other", label: "Other", description: "Something else that violates community rules" },
];

interface ReportModalProps {
    open: boolean;
    targetType: "post" | "comment" | "user";
    targetId: string | null;
    onClose: () => void;
    onSubmitted?: () => void;
}

export default function ReportModal({ open, targetType, targetId, onClose, onSubmitted }: ReportModalProps) {
    const { toast } = useToast();
    const [reason, setReason] = useState<ReportReason>("spam");
    const [details, setDetails] = useState("");
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!open || !targetId) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open, targetId, onClose]);

    if (!open || !targetId) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        setSubmitting(true);
        try {
            await apiClient.post("/interactions/report", {
                targetType,
                targetId,
                reason,
                details: details.trim(),
            });
            toast("Report submitted for moderation review.", "success");
            setDetails("");
            setReason("spam");
            onSubmitted?.();
            onClose();
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to submit report", "error");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-modal-title"
            onClick={onClose}
        >
            <div
                className="w-full max-w-md bg-[#111113] border border-white/[0.1] rounded-2xl p-5 shadow-2xl space-y-4"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-white">
                        <Flag className="w-4 h-4 text-rose-400" />
                        <h3 id="report-modal-title" className="text-sm font-semibold">
                            Report {targetType}
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close report dialog"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06]"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {REPORT_REASONS.map((item) => (
                            <label
                                key={item.value}
                                className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                                    reason === item.value
                                        ? "bg-white/[0.08] border-white/30"
                                        : "bg-zinc-900/50 border-white/[0.06] hover:border-white/[0.14]"
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="report-reason"
                                    value={item.value}
                                    checked={reason === item.value}
                                    onChange={() => setReason(item.value)}
                                    className="mt-0.5 accent-white"
                                />
                                <div className="min-w-0">
                                    <p className="text-xs font-medium text-white">{item.label}</p>
                                    <p className="text-[11px] text-zinc-400">{item.description}</p>
                                </div>
                            </label>
                        ))}
                    </div>

                    <div>
                        <label htmlFor="report-details" className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Additional details (optional)
                        </label>
                        <textarea
                            id="report-details"
                            rows={3}
                            maxLength={500}
                            value={details}
                            onChange={(e) => setDetails(e.target.value)}
                            placeholder="Share helpful context for moderators..."
                            className="w-full rounded-xl bg-zinc-900/70 border border-white/[0.08] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-white/25 resize-none"
                        />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-300 hover:bg-white/[0.06]"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={submitting}
                            className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-500 hover:bg-rose-400 text-white disabled:opacity-50 flex items-center gap-1.5"
                        >
                            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Submit Report
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
