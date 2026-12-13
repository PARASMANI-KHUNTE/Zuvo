"use client";
import React, { useState } from "react";
import { Check, Palette, RotateCcw, Sun, Moon } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/context/ToastContext";
import { computeContrastForeground, ThemeDensity, ThemeFontScale, ThemeRadius } from "@/lib/theme";

const QUICK_ACCENTS = ["#FFFFFF", "#10B981", "#38BDF8", "#A78BFA", "#FB7185", "#F59E0B", "#09090B"];

export default function AppearancePanel() {
    const { config, tokens, presets, saving, updateTheme, resetTheme } = useTheme();
    const { toast } = useToast();
    const [customHex, setCustomHex] = useState(config.accentHex || "");

    const applyUpdate = async (patch: Parameters<typeof updateTheme>[0], label?: string) => {
        try {
            await updateTheme(patch);
            toast(label || "Appearance updated", "success");
        } catch {
            toast("Failed to save theme preference", "error");
        }
    };

    const handleCustomAccentSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = customHex.trim();
        if (!/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
            toast("Enter a valid 6-digit hex color (e.g. #10B981)", "error");
            return;
        }
        await applyUpdate({ accentHex: trimmed.toUpperCase() }, "Custom accent applied");
    };

    const contrastRatioText = config.accentHex
        ? `Auto text: ${computeContrastForeground(config.accentHex)}`
        : `Preset auto-contrast (${tokens.primaryForeground})`;

    return (
        <div className="glass-panel p-6 sm:p-8 border border-border space-y-6">
            <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
                <div className="flex items-center gap-2.5">
                    <Palette className="w-5 h-5 text-primary" />
                    <div>
                        <h2 className="text-lg font-bold text-foreground">App Appearance & Theme</h2>
                        <p className="text-xs text-secondary">Synced across Web and Mobile with WCAG contrast protection.</p>
                    </div>
                </div>
                <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                        setCustomHex("");
                        await resetTheme();
                        toast("Reset to Zuvo Noir", "info");
                    }}
                    className="btn-secondary !py-1.5 !px-3 text-xs gap-1.5"
                >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
            </div>

            {/* Mode Polarity Toggle */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-surface-subtle border border-border">
                <div>
                    <p className="text-sm font-semibold text-foreground">Base Polarity</p>
                    <p className="text-xs text-secondary">Switch between Dark surfaces and Daylight Clean surfaces.</p>
                </div>
                <div className="flex items-center gap-1.5">
                    {(["dark", "light"] as const).map((m) => (
                        <button
                            key={m}
                            type="button"
                            onClick={() => applyUpdate({ mode: m }, `${m === "light" ? "Daylight" : "Dark"} mode activated`)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                                config.mode === m
                                    ? "bg-primary text-primary-foreground border-primary"
                                    : "bg-surface text-secondary border-border hover:text-foreground"
                            }`}
                        >
                            {m === "light" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                            {m === "light" ? "Light" : "Dark"}
                        </button>
                    ))}
                </div>
            </div>

            {/* Curated Theme Presets */}
            <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-secondary">Theme Presets</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {presets.map((preset) => {
                        const active = config.presetId === preset.id;
                        return (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                    setCustomHex("");
                                    applyUpdate({ presetId: preset.id, mode: preset.mode, accentHex: null }, `${preset.name} applied`);
                                }}
                                className={`p-3 rounded-xl border text-left transition-all relative ${
                                    active
                                        ? "border-primary ring-1 ring-primary bg-surface-elevated"
                                        : "border-border bg-surface-subtle hover:border-secondary"
                                }`}
                            >
                                <div className="flex items-center justify-between mb-2">
                                    <div className="flex items-center gap-1">
                                        <span
                                            className="w-4 h-4 rounded-full border border-white/20"
                                            style={{ backgroundColor: preset.background }}
                                        />
                                        <span
                                            className="w-4 h-4 rounded-full border border-black/20"
                                            style={{ backgroundColor: preset.primary }}
                                        />
                                    </div>
                                    {active && <Check className="w-3.5 h-3.5 text-primary" />}
                                </div>
                                <p className="text-xs font-semibold text-foreground truncate">{preset.name}</p>
                                <p className="text-[10px] text-secondary capitalize">{preset.mode}</p>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Custom Accent Hex */}
            <div className="space-y-2.5 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-secondary">Accent Color</p>
                    <span className="text-[11px] text-secondary">{contrastRatioText}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {QUICK_ACCENTS.map((hex) => {
                        const selected = (config.accentHex || tokens.primary).toUpperCase() === hex;
                        return (
                            <button
                                key={hex}
                                type="button"
                                aria-label={`Select accent ${hex}`}
                                onClick={() => {
                                    setCustomHex(hex);
                                    applyUpdate({ accentHex: hex }, "Accent color updated");
                                }}
                                className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform ${
                                    selected ? "scale-110 border-foreground" : "border-border"
                                }`}
                                style={{ backgroundColor: hex }}
                            >
                                {selected && (
                                    <Check className="w-3.5 h-3.5" style={{ color: computeContrastForeground(hex) }} />
                                )}
                            </button>
                        );
                    })}
                    <form onSubmit={handleCustomAccentSubmit} className="flex items-center gap-2 ml-auto">
                        <input
                            type="text"
                            value={customHex}
                            onChange={(e) => setCustomHex(e.target.value)}
                            placeholder="#10B981"
                            maxLength={7}
                            aria-label="Custom hex accent color"
                            className="form-input !w-28 !py-1.5 !px-2.5 text-xs font-mono"
                        />
                        <button type="submit" disabled={saving} className="btn-primary !py-1.5 !px-3 text-xs">
                            Apply
                        </button>
                    </form>
                </div>
            </div>

            {/* Layout Density, Radius & Font Scale */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-border">
                <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-secondary">Density</p>
                    <div className="flex gap-1.5">
                        {(["comfortable", "compact"] as ThemeDensity[]).map((d) => (
                            <button
                                key={d}
                                type="button"
                                onClick={() => applyUpdate({ density: d })}
                                className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                                    config.density === d
                                        ? "bg-primary text-primary-foreground border-primary"
                                        : "bg-surface-subtle text-secondary border-border"
                                }`}
                            >
                                {d}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-secondary">Corner Radius</p>
                    <div className="flex gap-1.5">
                        {(["sharp", "rounded", "pill"] as ThemeRadius[]).map((r) => (
                            <button
                                key={r}
                                type="button"
                                onClick={() => applyUpdate({ radius: r })}
                                className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                                    config.radius === r
                                        ? "bg-primary text-primary-foreground border-primary"
                                        : "bg-surface-subtle text-secondary border-border"
                                }`}
                            >
                                {r}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-secondary">Text Size</p>
                    <div className="flex gap-1.5">
                        {(["sm", "md", "lg"] as ThemeFontScale[]).map((fs) => (
                            <button
                                key={fs}
                                type="button"
                                onClick={() => applyUpdate({ fontScale: fs })}
                                className={`flex-1 py-1.5 rounded-lg text-xs font-medium uppercase border ${
                                    config.fontScale === fs
                                        ? "bg-primary text-primary-foreground border-primary"
                                        : "bg-surface-subtle text-secondary border-border"
                                }`}
                            >
                                {fs}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
