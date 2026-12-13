"use client";
import React, { useState } from "react";
import {
    Bookmark,
    Check,
    Edit3,
    LayoutGrid,
    Loader2,
    Plus,
    RotateCcw,
    Sliders,
    Sparkles,
    Trash2,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useToast } from "@/context/ToastContext";
import { HomeWidgetsConfig, MAX_SAVED_PRESETS, ModuleId, WorkspaceModuleMeta } from "@/lib/workspace";

const CATEGORY_LABELS: Record<WorkspaceModuleMeta["category"], string> = {
    social: "Social & Discovery",
    media: "Stories, Video & Live",
    messaging: "Messaging & Calls",
    profiles: "Profiles & Communities",
    commerce: "Marketplace & Careers",
};

const WIDGET_ITEMS: Array<{ key: keyof HomeWidgetsConfig; label: string; desc: string }> = [
    { key: "forYouFeed", label: "Home Feed Stream", desc: "Display posts and composer on your main landing screen" },
    { key: "trendingTags", label: "Trending Sidebar", desc: "Show top trending hashtags in the right sidebar" },
    { key: "storyBar", label: "Stories Bar", desc: "Show 24-hour story rings at the top of home" },
    { key: "notesStrip", label: "Inbox Notes Strip", desc: "Show 24-hour 60-char friend status notes above chats" },
    { key: "nearbyListings", label: "Nearby Listings", desc: "Highlight local marketplace deals near you" },
];

export default function WorkspacePanel() {
    const {
        config,
        savedPresets,
        manifest,
        builtinPresets,
        saving,
        isModuleEnabled,
        applyPreset,
        toggleModule,
        toggleWidget,
        saveCustomPreset,
        renamePreset,
        deletePreset,
    } = useWorkspace();
    const { toast } = useToast();

    const [newPresetName, setNewPresetName] = useState("");
    const [newPresetDesc, setNewPresetDesc] = useState("");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editingName, setEditingName] = useState("");

    const groupedModules = manifest.reduce<Record<string, WorkspaceModuleMeta[]>>((acc, mod) => {
        if (!acc[mod.category]) acc[mod.category] = [];
        acc[mod.category].push(mod);
        return acc;
    }, {});

    const handleApplyPreset = async (id: string, label: string) => {
        try {
            await applyPreset(id);
            toast(`Switched to "${label}" workspace`, "success");
        } catch {
            toast("Failed to switch workspace preset", "error");
        }
    };

    const handleToggleModule = async (id: ModuleId) => {
        try {
            await toggleModule(id);
        } catch (err: any) {
            toast(err?.message || "Could not update module", "info");
        }
    };

    const handleSavePreset = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = newPresetName.trim();
        if (!trimmed) {
            toast("Enter a name for your custom preset", "error");
            return;
        }
        try {
            const created = await saveCustomPreset({
                name: trimmed,
                description: newPresetDesc.trim() || `${config.enabledModules.length} enabled modules`,
            });
            if (created) {
                setNewPresetName("");
                setNewPresetDesc("");
                toast(`Saved preset "${trimmed}"`, "success");
            }
        } catch (err: any) {
            toast(err?.response?.data?.message || "Failed to save preset", "error");
        }
    };

    const handleRename = async (presetId: string) => {
        const trimmed = editingName.trim();
        if (!trimmed) return;
        try {
            await renamePreset(presetId, { name: trimmed });
            setEditingId(null);
            setEditingName("");
            toast("Preset renamed", "success");
        } catch {
            toast("Failed to rename preset", "error");
        }
    };

    const handleDeletePreset = async (presetId: string, name: string) => {
        try {
            await deletePreset(presetId);
            toast(`Deleted preset "${name}"`, "info");
        } catch {
            toast("Failed to delete preset", "error");
        }
    };

    return (
        <div className="glass-panel p-6 sm:p-8 border border-border space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                <div className="flex items-center gap-2.5">
                    <LayoutGrid className="w-5 h-5 text-primary" />
                    <div>
                        <h2 className="text-lg font-bold text-foreground">Customize Workspace &amp; Presets</h2>
                        <p className="text-xs text-secondary">
                            Choose only the features you want. Hidden modules remove nav clutter and skip background fetches.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleApplyPreset("standard", "Standard")}
                    className="btn-secondary !py-1.5 !px-3 text-xs gap-1.5"
                >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    Reset to Standard
                </button>
            </div>

            {/* Built-in Experience Presets */}
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-secondary flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-primary" /> Built-in Presets
                    </p>
                    <span className="text-[11px] text-secondary">{config.enabledModules.length} modules active</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {builtinPresets.map((preset) => {
                        const active = config.activePresetId === preset.id;
                        return (
                            <button
                                key={preset.id}
                                type="button"
                                disabled={saving}
                                onClick={() => handleApplyPreset(preset.id, preset.name)}
                                className={`text-left p-3.5 rounded-xl border transition-all space-y-1.5 ${
                                    active
                                        ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                                        : "border-border bg-surface-subtle hover:border-secondary/40"
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-foreground truncate">{preset.name}</span>
                                    {active && (
                                        <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0">
                                            <Check className="w-2.5 h-2.5" />
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-secondary line-clamp-2 leading-relaxed">{preset.description}</p>
                                <p className="text-[10px] font-medium text-muted pt-0.5">
                                    {preset.enabledModules.length} features included
                                </p>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* My Saved Custom Presets */}
            <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-secondary flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-primary" /> My Saved Presets ({savedPresets.length}/{MAX_SAVED_PRESETS})
                    </p>
                </div>

                {savedPresets.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {savedPresets.map((preset) => {
                            const pid = preset.presetId || preset.id;
                            const active = config.activePresetId === pid;
                            const isEditing = editingId === pid;
                            return (
                                <div
                                    key={pid}
                                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                                        active
                                            ? "border-primary bg-primary/10"
                                            : "border-border bg-surface-subtle"
                                    }`}
                                >
                                    {isEditing ? (
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                value={editingName}
                                                onChange={(e) => setEditingName(e.target.value)}
                                                placeholder="Preset name"
                                                className="flex-1 bg-surface border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => handleRename(pid)}
                                                className="px-2.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                                            >
                                                Save
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setEditingId(null)}
                                                className="px-2 py-1.5 rounded-lg border border-border text-xs text-secondary"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="flex items-start justify-between gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset(pid, preset.name)}
                                                className="text-left flex-1 min-w-0"
                                            >
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-xs font-bold text-foreground truncate">{preset.name}</span>
                                                    {active && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
                                                </div>
                                                <p className="text-[11px] text-secondary truncate mt-0.5">
                                                    {preset.description || `${preset.enabledModules.length} modules`}
                                                </p>
                                            </button>
                                            <div className="flex items-center gap-1 flex-shrink-0">
                                                <button
                                                    type="button"
                                                    aria-label={`Rename ${preset.name}`}
                                                    onClick={() => {
                                                        setEditingId(pid);
                                                        setEditingName(preset.name);
                                                    }}
                                                    className="p-1.5 rounded-lg text-secondary hover:text-foreground hover:bg-surface"
                                                >
                                                    <Edit3 className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label={`Delete ${preset.name}`}
                                                    onClick={() => handleDeletePreset(pid, preset.name)}
                                                    className="p-1.5 rounded-lg text-secondary hover:text-rose-400 hover:bg-rose-500/10"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                {savedPresets.length < MAX_SAVED_PRESETS && (
                    <form onSubmit={handleSavePreset} className="flex flex-col sm:flex-row gap-2.5 p-3.5 rounded-xl bg-surface-subtle border border-border">
                        <input
                            type="text"
                            maxLength={40}
                            value={newPresetName}
                            onChange={(e) => setNewPresetName(e.target.value)}
                            placeholder="Preset name (e.g. Work Focus)"
                            className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                        />
                        <input
                            type="text"
                            maxLength={120}
                            value={newPresetDesc}
                            onChange={(e) => setNewPresetDesc(e.target.value)}
                            placeholder="Optional short note..."
                            className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                        />
                        <button
                            type="submit"
                            disabled={saving || !newPresetName.trim()}
                            className="btn-primary !py-2 !px-4 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                            <Plus className="w-3.5 h-3.5" /> Save Current Layout
                        </button>
                    </form>
                )}
            </div>

            {/* Individual Module Toggles */}
            <div className="space-y-4 pt-2 border-t border-border">
                <p className="text-xs font-semibold uppercase tracking-wider text-secondary flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-primary" /> Individual Feature Modules
                </p>
                <div className="space-y-5">
                    {(Object.keys(CATEGORY_LABELS) as Array<WorkspaceModuleMeta["category"]>).map((cat) => {
                        const items = groupedModules[cat] || [];
                        if (items.length === 0) return null;
                        return (
                            <div key={cat} className="space-y-2">
                                <h3 className="text-xs font-semibold text-foreground">{CATEGORY_LABELS[cat]}</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                    {items.map((mod) => {
                                        const enabled = isModuleEnabled(mod.id);
                                        return (
                                            <label
                                                key={mod.id}
                                                className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                                                    enabled
                                                        ? "border-primary/40 bg-primary/5"
                                                        : "border-border bg-surface-subtle opacity-80"
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs font-semibold text-foreground">{mod.label}</span>
                                                        {mod.phase > 1 && (
                                                            <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-surface border border-border text-secondary">
                                                                Phase {mod.phase}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] text-secondary leading-snug mt-0.5">{mod.description}</p>
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    checked={enabled}
                                                    onChange={() => handleToggleModule(mod.id)}
                                                    className="h-4 w-4 accent-emerald-500 flex-shrink-0 cursor-pointer"
                                                />
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Home Screen Widgets */}
            <div className="space-y-3 pt-2 border-t border-border">
                <p className="text-xs font-semibold uppercase tracking-wider text-secondary">Home Screen Widgets</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {WIDGET_ITEMS.map((item) => {
                        const enabled = Boolean(config.homeWidgets?.[item.key]);
                        return (
                            <label
                                key={item.key}
                                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-surface-subtle cursor-pointer"
                            >
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold text-foreground">{item.label}</p>
                                    <p className="text-[11px] text-secondary">{item.desc}</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={enabled}
                                    onChange={() => toggleWidget(item.key)}
                                    className="h-4 w-4 accent-emerald-500 flex-shrink-0 cursor-pointer"
                                />
                            </label>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
