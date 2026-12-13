"use client";
import React, { useState } from "react";
import Link from "next/link";
import { LayoutGrid, Lock, Sparkles } from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useToast } from "@/context/ToastContext";
import { ModuleId } from "@/lib/workspace";

interface ModuleGuardProps {
    moduleId: ModuleId;
    title?: string;
    description?: string;
    children: React.ReactNode;
}

export default function ModuleGuard({ moduleId, title, description, children }: ModuleGuardProps) {
    const { isModuleEnabled, manifest, toggleModule } = useWorkspace();
    const { toast } = useToast();
    const [enabling, setEnabling] = useState(false);

    if (isModuleEnabled(moduleId)) {
        return <>{children}</>;
    }

    const meta = manifest.find((m) => m.id === moduleId);
    const label = title || meta?.label || "Feature";
    const desc =
        description ||
        meta?.description ||
        "You turned this module off in your workspace preferences so your app stays focused.";

    const handleEnable = async () => {
        setEnabling(true);
        try {
            await toggleModule(moduleId);
            toast(`${label} enabled`, "success");
        } catch {
            toast(`Failed to enable ${label}`, "error");
        } finally {
            setEnabling(false);
        }
    };

    return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
            <div className="glass-panel max-w-md w-full p-8 border border-border text-center space-y-5">
                <div className="w-12 h-12 rounded-2xl bg-surface-subtle border border-border flex items-center justify-center mx-auto">
                    <Lock className="w-5 h-5 text-secondary" />
                </div>
                <div className="space-y-1.5">
                    <h2 className="text-lg font-bold text-foreground">{label} is Disabled</h2>
                    <p className="text-xs text-secondary leading-relaxed">{desc}</p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                    <button
                        type="button"
                        disabled={enabling}
                        onClick={handleEnable}
                        className="btn-primary flex-1 !py-2.5 text-xs flex items-center justify-center gap-1.5"
                    >
                        <Sparkles className="w-3.5 h-3.5" />
                        {enabling ? "Enabling..." : `Enable ${label}`}
                    </button>
                    <Link
                        href="/settings?tab=workspace"
                        className="btn-secondary flex-1 !py-2.5 text-xs flex items-center justify-center gap-1.5"
                    >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        Customize Workspace
                    </Link>
                </div>
            </div>
        </div>
    );
}
