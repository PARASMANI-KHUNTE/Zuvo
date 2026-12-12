"use client";
import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import apiClient from "@/lib/api";
import { useToast } from "@/context/ToastContext";

const NOTIFICATION_KEYS = ["email", "push", "in_app", "dm"] as const;
const NOTIFICATION_LABELS: Record<string, string> = {
    email: "Email Notifications",
    push: "Push Notifications",
    in_app: "In-app Badges",
    dm: "Direct Messages",
};

export default function NotificationPrefsPanel() {
    const { toast } = useToast();
    const [prefs, setPrefs] = useState<Record<string, boolean>>({
        email: true,
        push: true,
        in_app: true,
        dm: true,
    });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchPrefs = async () => {
            try {
                const res = await apiClient.get("/notifications/preferences");
                if (res.data.success && res.data.data) {
                    setPrefs((prev) => ({ ...prev, ...res.data.data }));
                }
            } catch {
                // Non-blocking fallback to default flags
            } finally {
                setLoading(false);
            }
        };
        fetchPrefs();
    }, []);

    const togglePref = async (key: string) => {
        const newVal = !prefs[key];
        setPrefs((prev) => ({ ...prev, [key]: newVal }));
        try {
            await apiClient.put("/notifications/preferences", { [key]: newVal });
            toast("Notification preference updated", "success");
        } catch {
            setPrefs((prev) => ({ ...prev, [key]: !newVal }));
            toast("Failed to update preference", "error");
        }
    };

    if (loading) {
        return (
            <div className="glass-panel p-8 rounded-2xl border border-white/5 flex items-center justify-center min-h-[200px]">
                <Loader2 className="w-6 h-6 text-primary animate-spin" />
            </div>
        );
    }

    return (
        <div className="glass-panel p-8 rounded-2xl border border-white/5 space-y-6">
            <h2 className="text-lg font-bold text-white border-b border-white/10 pb-4 mb-6">Notification Preferences</h2>
            <div className="space-y-4">
                {NOTIFICATION_KEYS.map((key) => (
                    <div key={key} className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-white/5 hover:bg-white/10 transition-colors">
                        <p className="font-bold text-slate-200">{NOTIFICATION_LABELS[key]}</p>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(prefs[key])}
                            aria-label={NOTIFICATION_LABELS[key]}
                            onClick={() => togglePref(key)}
                            className={`w-12 h-6 rounded-full relative transition-colors duration-300 ${prefs[key] ? "bg-emerald-500" : "bg-slate-700"}`}
                        >
                            <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 ${prefs[key] ? "right-1" : "left-1"}`} />
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}
