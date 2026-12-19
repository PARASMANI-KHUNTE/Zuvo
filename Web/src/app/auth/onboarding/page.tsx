"use client";

import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
    AtSign,
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    LayoutGrid,
    Loader2,
    Sliders,
    Sparkles,
    XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { BUILTIN_PRESETS, MODULE_MANIFEST, ModuleId } from "@/lib/workspace";

export default function OnboardingPage() {
    const router = useRouter();
    const { user, loading: authLoading, checkAuth } = useAuth();
    const { updateWorkspace } = useWorkspace();

    const [step, setStep] = useState<1 | 2>(1);
    const [username, setUsername] = useState("");
    const [status, setStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
    const [selectedPresetId, setSelectedPresetId] = useState<string>("standard");
    const [selectedModules, setSelectedModules] = useState<ModuleId[]>([
        ...BUILTIN_PRESETS.standard.enabledModules,
    ]);
    const [showCustomToggles, setShowCustomToggles] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    // Redirect unauthenticated guests to login or already-onboarded users to home
    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push("/auth/login");
            return;
        }
        if (user.hasSetUsername) {
            router.push("/");
        }
    }, [user, authLoading, router]);

    // Live username availability validation
    useEffect(() => {
        if (!username || username.length < 3) {
            setStatus("idle");
            return;
        }
        const timer = setTimeout(async () => {
            setStatus("checking");
            try {
                const res = await apiClient.get(`/auth/check-username/${encodeURIComponent(username)}`);
                setStatus(res.data.available ? "available" : "taken");
            } catch {
                setStatus("idle");
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [username]);

    const handlePickPreset = (presetId: string) => {
        const preset = BUILTIN_PRESETS[presetId];
        if (!preset) return;
        setSelectedPresetId(presetId);
        setSelectedModules([...preset.enabledModules]);
    };

    const handleToggleModule = (id: ModuleId) => {
        setSelectedPresetId("custom");
        setSelectedModules((prev) => {
            if (prev.includes(id)) {
                if (prev.length <= 1) return prev;
                return prev.filter((m) => m !== id);
            }
            return [...prev, id];
        });
    };

    const handleStepOneNext = (e: React.FormEvent) => {
        e.preventDefault();
        if (status !== "available") return;
        setError(null);
        setStep(2);
    };

    const handleCompleteOnboarding = async (useStandardDefaults = false) => {
        if (!username || status !== "available") return;
        setLoading(true);
        setError(null);

        const finalPreset = useStandardDefaults ? "standard" : selectedPresetId;
        const presetMeta = BUILTIN_PRESETS[finalPreset];
        const finalModules = useStandardDefaults
            ? BUILTIN_PRESETS.standard.enabledModules
            : selectedModules;
        const finalWidgets = presetMeta
            ? presetMeta.homeWidgets
            : {
                  storyBar: finalModules.includes("stories"),
                  notesStrip: finalModules.includes("notes"),
                  forYouFeed: finalModules.includes("feed"),
                  trendingTags: finalModules.includes("explore"),
                  nearbyListings: finalModules.includes("marketplace"),
              };

        try {
            await apiClient.put("/auth/profile", {
                username: username.toLowerCase(),
                hasSetUsername: true,
            });
            await updateWorkspace({
                activePresetId: finalPreset,
                enabledModules: [...finalModules],
                pinnedNav: presetMeta
                    ? [...presetMeta.pinnedNav]
                    : finalModules.slice(0, 4),
                homeWidgets: finalWidgets,
                onboardingCompletedModules: true,
            });
            setSuccess(true);
            await checkAuth();
            setTimeout(() => {
                router.push("/");
            }, 1400);
        } catch (err: any) {
            setError(err.response?.data?.message || "Failed to finish setup. Please try again.");
            setLoading(false);
        }
    };

    if (!user) return null;

    return (
        <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-background">
            <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`glass-panel w-full p-6 sm:p-10 space-y-6 relative overflow-hidden border border-border ${
                    step === 2 ? "max-w-3xl" : "max-w-lg"
                }`}
            >
                <div className="flex items-center justify-between text-xs text-secondary">
                    <span className="font-semibold uppercase tracking-wider">Step {step} of 2</span>
                    <div className="flex gap-1.5">
                        <span className={`h-1.5 w-8 rounded-full ${step >= 1 ? "bg-primary" : "bg-border"}`} />
                        <span className={`h-1.5 w-8 rounded-full ${step >= 2 ? "bg-primary" : "bg-border"}`} />
                    </div>
                </div>

                {success ? (
                    <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-8 text-center space-y-4"
                    >
                        <div className="w-16 h-16 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto">
                            <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                        </div>
                        <div className="space-y-1">
                            <h3 className="text-xl font-bold text-foreground">Workspace Ready!</h3>
                            <p className="text-secondary text-sm">
                                Welcome <span className="text-emerald-400 font-semibold">@{username}</span> — {selectedModules.length} features tailored for you.
                            </p>
                        </div>
                        <p className="text-emerald-400/70 text-xs italic">Redirecting to your Zuvo workspace...</p>
                    </motion.div>
                ) : step === 1 ? (
                    <>
                        <div className="text-center space-y-3">
                            <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-primary/10">
                                <Sparkles className="w-7 h-7 text-primary" />
                            </div>
                            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Claim Your Handle</h1>
                            <p className="text-secondary text-sm">
                                Welcome to Zuvo, <span className="text-foreground font-semibold">{user.name}</span>. Next you&apos;ll choose which Zuvo modules to enable.
                            </p>
                        </div>

                        <form className="space-y-6" onSubmit={handleStepOneNext}>
                            {error && (
                                <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 text-center">
                                    <p className="text-red-400 text-sm font-medium">{error}</p>
                                </div>
                            )}

                            <div className="space-y-2.5">
                                <label className="text-xs font-semibold text-secondary uppercase tracking-wider ml-1 flex justify-between items-center">
                                    <span>Choose Username</span>
                                    {status === "checking" && <Loader2 className="w-3 h-3 animate-spin text-secondary" />}
                                    {status === "available" && (
                                        <span className="text-emerald-400 flex items-center gap-1 text-[10px] normal-case font-normal">
                                            <CheckCircle2 className="w-3 h-3" /> Available
                                        </span>
                                    )}
                                    {status === "taken" && (
                                        <span className="text-red-400 flex items-center gap-1 text-[10px] normal-case font-normal">
                                            <XCircle className="w-3 h-3" /> Taken
                                        </span>
                                    )}
                                </label>

                                <div className="relative group">
                                    <AtSign className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted group-focus-within:text-primary transition-colors" />
                                    <input
                                        type="text"
                                        required
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase())}
                                        placeholder="yourname"
                                        className={`w-full bg-surface-subtle border rounded-2xl py-4 pl-12 pr-4 outline-none transition-all text-lg font-medium tracking-wide text-foreground ${
                                            status === "available"
                                                ? "border-emerald-500/40 focus:border-emerald-500/60"
                                                : status === "taken"
                                                ? "border-red-500/40 focus:border-red-500/60"
                                                : "border-border focus:border-primary/60"
                                        }`}
                                    />
                                </div>
                                <p className="text-[11px] text-secondary ml-1">Use letters, numbers, and underscores. Min 3 characters.</p>
                            </div>

                            <button
                                type="submit"
                                disabled={status !== "available"}
                                className="btn-primary w-full flex items-center justify-center gap-3 group h-[54px] font-bold text-base disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
                            >
                                Next: Customize Your Zuvo
                                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                            </button>
                        </form>
                    </>
                ) : (
                    <div className="space-y-6">
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-primary text-xs font-semibold">
                                <LayoutGrid className="w-4 h-4" /> Zero-Bloat Modular Setup
                            </div>
                            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                                Pick What You Want on Your Screen
                            </h1>
                            <p className="text-secondary text-xs sm:text-sm">
                                Start with a preset inspired by your favorite apps or toggle individual modules. You can change presets anytime in Settings.
                            </p>
                        </div>

                        {error && (
                            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 text-center">
                                <p className="text-red-400 text-xs font-medium">{error}</p>
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            {Object.values(BUILTIN_PRESETS).map((preset) => {
                                const active = selectedPresetId === preset.id;
                                return (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => handlePickPreset(preset.id)}
                                        className={`text-left p-3.5 rounded-xl border transition-all space-y-1 ${
                                            active
                                                ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                                                : "border-border bg-surface-subtle hover:border-secondary/40"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-1.5">
                                            <span className="text-xs font-bold text-foreground truncate">{preset.name}</span>
                                            {active && (
                                                <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0">
                                                    <Check className="w-2.5 h-2.5" />
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-secondary line-clamp-2 leading-snug">{preset.description}</p>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="space-y-3">
                            <button
                                type="button"
                                onClick={() => setShowCustomToggles((p) => !p)}
                                className="text-xs font-semibold text-primary flex items-center gap-1.5 hover:underline"
                            >
                                <Sliders className="w-3.5 h-3.5" />
                                {showCustomToggles ? "Hide individual modules" : `Fine-tune individual modules (${selectedModules.length} selected)`}
                            </button>

                            {showCustomToggles && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                                    {MODULE_MANIFEST.map((mod) => {
                                        const active = selectedModules.includes(mod.id);
                                        return (
                                            <label
                                                key={mod.id}
                                                className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer text-xs ${
                                                    active
                                                        ? "border-primary/40 bg-primary/5"
                                                        : "border-border bg-surface-subtle opacity-75"
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-foreground truncate">{mod.label}</p>
                                                    <p className="text-[10px] text-secondary truncate">{mod.description}</p>
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    checked={active}
                                                    onChange={() => handleToggleModule(mod.id)}
                                                    className="h-4 w-4 accent-emerald-500 flex-shrink-0"
                                                />
                                            </label>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-border">
                            <div className="flex items-center gap-3 w-full sm:w-auto">
                                <button
                                    type="button"
                                    onClick={() => setStep(1)}
                                    className="btn-secondary !py-2.5 !px-4 text-xs flex items-center gap-1.5"
                                >
                                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => handleCompleteOnboarding(true)}
                                    className="text-xs text-secondary hover:text-foreground underline"
                                >
                                    Skip (Use Standard)
                                </button>
                            </div>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => handleCompleteOnboarding(false)}
                                className="btn-primary w-full sm:w-auto !py-3 !px-6 text-sm font-bold flex items-center justify-center gap-2"
                            >
                                {loading ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <>
                                        Launch My Zuvo (@{username})
                                        <ArrowRight className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                )}
            </motion.div>
        </div>
    );
}
