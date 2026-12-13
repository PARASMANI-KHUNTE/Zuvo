"use client";
import React, { useState } from "react";
import { Check, Palette, RotateCcw, X } from "lucide-react";
import { CHAT_QUICK_REACTIONS, CHAT_THEME_PRESETS, ChatTheme } from "@/lib/chatThemes";

interface ChatThemeModalProps {
    currentTheme: ChatTheme;
    saving?: boolean;
    onClose: () => void;
    onSelect: (patch: Partial<ChatTheme>) => Promise<void>;
}

export default function ChatThemeModal({ currentTheme, saving, onClose, onSelect }: ChatThemeModalProps) {
    const [blur, setBlur] = useState(Boolean(currentTheme.wallpaperBlur));
    const [quickEmoji, setQuickEmoji] = useState(currentTheme.quickEmoji || "❤️");

    return (
        <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
        >
            <div
                className="w-full max-w-md bg-zinc-900 border border-white/10 rounded-2xl p-5 space-y-5 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <div className="flex items-center gap-2">
                        <Palette className="w-4 h-4 text-emerald-400" />
                        <h3 className="text-sm font-bold text-white">Chat Theme &amp; Wallpaper</h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close chat theme picker"
                        className="p-1 text-zinc-400 hover:text-white"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                    {CHAT_THEME_PRESETS.map((preset) => {
                        const active = currentTheme.presetId === preset.presetId;
                        return (
                            <button
                                key={preset.presetId}
                                type="button"
                                disabled={saving}
                                onClick={() => onSelect({ ...preset, wallpaperBlur: blur, quickEmoji })}
                                className={`p-3 rounded-xl border text-left transition-all space-y-2 ${
                                    active
                                        ? "border-emerald-400 bg-white/[0.06]"
                                        : "border-white/10 bg-white/[0.02] hover:border-white/25"
                                }`}
                            >
                                <div
                                    className="h-12 rounded-lg p-2 flex flex-col justify-between border border-white/10"
                                    style={{ background: preset.wallpaperValue }}
                                >
                                    <div className="flex items-center justify-between">
                                        <span
                                            className="w-8 h-2.5 rounded-full"
                                            style={{ backgroundColor: preset.receiverBubbleColor }}
                                        />
                                        {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                                    </div>
                                    <div className="flex justify-end">
                                        <span
                                            className="w-10 h-2.5 rounded-full"
                                            style={{ backgroundColor: preset.senderBubbleColor }}
                                        />
                                    </div>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-white">{preset.name}</span>
                                    <span className="text-xs">{preset.quickEmoji}</span>
                                </div>
                            </button>
                        );
                    })}
                </div>

                <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Quick Reaction Emoji</p>
                    <div className="flex items-center gap-2">
                        {CHAT_QUICK_REACTIONS.map((emoji) => (
                            <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                    setQuickEmoji(emoji);
                                    onSelect({ ...currentTheme, wallpaperBlur: blur, quickEmoji: emoji });
                                }}
                                className={`w-9 h-9 rounded-xl text-base flex items-center justify-center border transition-all ${
                                    quickEmoji === emoji
                                        ? "border-emerald-400 bg-emerald-500/15"
                                        : "border-white/10 bg-white/[0.03] hover:bg-white/[0.08]"
                                }`}
                            >
                                {emoji}
                            </button>
                        ))}
                    </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] cursor-pointer">
                    <div>
                        <p className="text-xs font-semibold text-white">Soft Wallpaper Depth</p>
                        <p className="text-[11px] text-zinc-400">Applies subtle backdrop blur behind message bubbles</p>
                    </div>
                    <input
                        type="checkbox"
                        checked={blur}
                        onChange={(e) => {
                            const nextBlur = e.target.checked;
                            setBlur(nextBlur);
                            onSelect({ ...currentTheme, wallpaperBlur: nextBlur, quickEmoji });
                        }}
                        className="h-4 w-4 accent-emerald-500"
                    />
                </label>

                <div className="flex items-center justify-between pt-1">
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => onSelect(CHAT_THEME_PRESETS[0])}
                        className="text-xs text-zinc-400 hover:text-white flex items-center gap-1.5"
                    >
                        <RotateCcw className="w-3.5 h-3.5" /> Reset to Default
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="btn-primary !py-1.5 !px-4 text-xs"
                    >
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
}
