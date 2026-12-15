"use client";
import React, { useEffect, useState } from "react";
import Image from "next/image";
import { Home, Compass, Bell, MessageSquare, Settings, LogOut, User, Plus, Bookmark, LayoutGrid, Check, ChevronDown, Users, Building2, Briefcase, Radio, Video, ShoppingBag } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { safeImageSrc } from "@/lib/media";
import apiClient, { setActiveOrgContext } from "@/lib/api";
import { useActingOrg } from "@/hooks/useActingOrg";
import { useAuth } from "@/context/AuthContext";
import { useModals } from "@/context/ModalContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useToast } from "@/context/ToastContext";

export default function Sidebar() {
    const router = useRouter();
    const pathname = usePathname();
    const { logout, user } = useAuth();
    const { openModal } = useModals();
    const { config, builtinPresets, savedPresets, isModuleEnabled, applyPreset } = useWorkspace();
    const { toast } = useToast();
    const [presetOpen, setPresetOpen] = useState(false);
    const [myOrgs, setMyOrgs] = useState<any[]>([]);
    const actingOrg = useActingOrg();

    useEffect(() => {
        if (user) {
            apiClient.get("/orgs/mine")
                .then((res) => setMyOrgs(Array.isArray(res.data?.data) ? res.data.data : []))
                .catch(() => setMyOrgs([]));
        } else {
            setMyOrgs([]);
        }
    }, [user]);

    const activePreset =
        builtinPresets.find((p) => p.id === config.activePresetId) ||
        savedPresets.find((p) => (p.presetId || p.id) === config.activePresetId);

    const handleLogout = async () => {
        await logout();
        router.push("/");
    };

    const handleQuickPreset = async (id: string, name: string) => {
        setPresetOpen(false);
        try {
            await applyPreset(id);
            toast(`Switched to "${name}"`, "success");
        } catch {
            toast("Failed to switch workspace preset", "error");
        }
    };

    return (
        <div className="flex flex-col gap-3 w-full">
            {/* Navigation Card */}
            <div className="bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] rounded-xl p-2 flex flex-col gap-0.5">
                {isModuleEnabled("feed") && (
                    <SidebarItem
                        icon={<Home className="w-4 h-4" />}
                        label="Home"
                        active={pathname === "/" || pathname === "/home"}
                        onClick={() => router.push("/")}
                    />
                )}
                {isModuleEnabled("explore") && (
                    <SidebarItem
                        icon={<Compass className="w-4 h-4" />}
                        label="Explore"
                        active={pathname === "/explore"}
                        onClick={() => router.push("/explore")}
                    />
                )}
                {(isModuleEnabled("feed") || isModuleEnabled("explore")) && (
                    <SidebarItem
                        icon={<Bookmark className="w-4 h-4" />}
                        label="Saved"
                        active={pathname === "/saved"}
                        onClick={() => router.push("/saved")}
                    />
                )}
                {isModuleEnabled("shorts") && (
                    <SidebarItem
                        icon={
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="m10 8 6 4-6 4V8Z" />
                                <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
                            </svg>
                        }
                        label="Shorts"
                        active={pathname === "/shorts"}
                        onClick={() => router.push("/shorts")}
                    />
                )}
                <SidebarItem
                    icon={<Bell className="w-4 h-4" />}
                    label="Notifications"
                    active={pathname === "/notifications"}
                    onClick={() => router.push("/notifications")}
                />
                {isModuleEnabled("chat") && (
                    <SidebarItem
                        icon={<MessageSquare className="w-4 h-4" />}
                        label="Messages"
                        active={pathname === "/messages"}
                        onClick={() => router.push("/messages")}
                    />
                )}
                {isModuleEnabled("communities") && (
                    <SidebarItem
                        icon={<Users className="w-4 h-4" />}
                        label="Communities"
                        active={pathname.startsWith("/communities") || pathname.startsWith("/c/")}
                        onClick={() => router.push("/communities")}
                    />
                )}
                {isModuleEnabled("business_tools") && (
                    <SidebarItem
                        icon={<Building2 className="w-4 h-4" />}
                        label="Organizations"
                        active={pathname.startsWith("/orgs")}
                        onClick={() => router.push("/orgs")}
                    />
                )}
                {isModuleEnabled("jobs") && (
                    <SidebarItem
                        icon={<Briefcase className="w-4 h-4" />}
                        label="Jobs"
                        active={pathname.startsWith("/jobs")}
                        onClick={() => router.push("/jobs")}
                    />
                )}
                {isModuleEnabled("calls") && (
                    <SidebarItem
                        icon={<Radio className="w-4 h-4" />}
                        label="Audio Spaces"
                        active={pathname.startsWith("/spaces")}
                        onClick={() => router.push("/spaces")}
                    />
                )}
                {isModuleEnabled("live") && (
                    <SidebarItem
                        icon={<Video className="w-4 h-4" />}
                        label="Go Live"
                        active={pathname.startsWith("/live")}
                        onClick={() => router.push("/live")}
                    />
                )}
                {isModuleEnabled("marketplace") && (
                    <SidebarItem
                        icon={<ShoppingBag className="w-4 h-4" />}
                        label="Marketplace"
                        active={pathname.startsWith("/marketplace")}
                        onClick={() => router.push("/marketplace")}
                    />
                )}

                {isModuleEnabled("feed") && (
                    <div className="pt-2 mt-1 border-t border-white/[0.06]">
                        <button
                            onClick={() => openModal("compose")}
                            className="w-full py-2.5 px-3 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 active:scale-[0.98] transition-all font-medium text-xs flex items-center justify-center gap-2 shadow-sm"
                        >
                            <Plus className="w-3.5 h-3.5" />
                            <span>New Post</span>
                        </button>
                    </div>
                )}
            </div>

            {/* Quick Preset Switcher + Act-As Identity Switcher */}
            {myOrgs.length > 0 && (
                <div className={`backdrop-blur-xl rounded-xl p-2.5 space-y-1.5 border transition-colors ${actingOrg.orgId ? "bg-sky-950/35 border-sky-500/40" : "bg-[#111113]/80 border-white/[0.08]"}`}>
                    <div className="flex items-center justify-between px-1">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            Acting As
                        </label>
                        {actingOrg.orgId && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[9px] font-bold uppercase">
                                Org Mode
                            </span>
                        )}
                    </div>
                    <select
                        value={actingOrg.orgId || ""}
                        onChange={(e) => {
                            const nextId = e.target.value || null;
                            const found = myOrgs.find((o) => o._id === nextId);
                            setActiveOrgContext(
                                nextId,
                                found?.name || null,
                                found ? { slug: found.slug, role: found.viewerRole, logo: found.logo } : undefined
                            );
                            toast(found ? `Now acting as ${found.name}` : "Switched to Personal identity", "info");
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs text-white focus:outline-none"
                    >
                        <option value="">Personal (@{user?.username || "me"})</option>
                        {myOrgs.map((org) => (
                            <option key={org._id} value={org._id}>
                                {org.name} ({org.viewerRole})
                            </option>
                        ))}
                    </select>
                    {actingOrg.orgId && actingOrg.slug && (
                        <button
                            type="button"
                            onClick={() => router.push(`/orgs/${actingOrg.slug}`)}
                            className="w-full text-left px-1.5 py-1 rounded text-[11px] text-sky-300 hover:bg-sky-500/15 font-medium truncate"
                        >
                            Open {actingOrg.orgName} Studio &rarr;
                        </button>
                    )}
                </div>
            )}

            {/* Quick Preset Switcher */}
            <div className="bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] rounded-xl p-2 space-y-1">
                <button
                    type="button"
                    onClick={() => setPresetOpen((p) => !p)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-300 hover:bg-white/[0.04] transition-colors"
                >
                    <span className="flex items-center gap-2 truncate">
                        <LayoutGrid className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />
                        <span className="truncate font-medium">
                            {activePreset?.name || "Custom Layout"}
                        </span>
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${presetOpen ? "rotate-180" : ""}`} />
                </button>
                {presetOpen && (
                    <div className="pt-1 space-y-0.5 max-h-56 overflow-y-auto border-t border-white/[0.06]">
                        {[...savedPresets, ...builtinPresets].map((preset) => {
                            const pid = preset.presetId || preset.id;
                            const active = config.activePresetId === pid;
                            return (
                                <button
                                    key={pid}
                                    type="button"
                                    onClick={() => handleQuickPreset(pid, preset.name)}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] transition-colors ${
                                        active
                                            ? "bg-white/[0.08] text-white font-semibold"
                                            : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
                                    }`}
                                >
                                    <span className="truncate">{preset.name}</span>
                                    {active && <Check className="w-3 h-3 text-emerald-400 flex-shrink-0" />}
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={() => {
                                setPresetOpen(false);
                                router.push("/settings?tab=workspace");
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] text-emerald-400 hover:bg-emerald-500/10 font-medium"
                        >
                            + Manage Modules &amp; Presets
                        </button>
                    </div>
                )}
            </div>

            {/* Profile & Settings Section */}
            <div className="bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] rounded-xl p-2 flex flex-col gap-0.5">
                {user?.username && (
                    <SidebarItem
                        icon={
                            <div className="w-4 h-4 rounded-full overflow-hidden bg-zinc-800 border border-white/10 relative">
                                {(() => {
                                    const avatarUrl = safeImageSrc(user.avatar, "");
                                    return avatarUrl ? (
                                        <Image src={avatarUrl} alt="me" fill unoptimized className="object-cover" />
                                    ) : (
                                        <User className="w-full h-full p-0.5 text-zinc-400" />
                                    );
                                })()}
                            </div>
                        }
                        label="Profile"
                        active={pathname === `/profile/${user.username}`}
                        onClick={() => router.push(`/profile/${user.username}`)}
                    />
                )}
                <SidebarItem
                    icon={<Settings className="w-4 h-4" />}
                    label="Settings"
                    active={pathname === "/settings"}
                    onClick={() => router.push("/settings")}
                />
                <SidebarItem
                    icon={<LogOut className="w-4 h-4 text-zinc-500" />}
                    label="Logout"
                    onClick={handleLogout}
                    textColor="text-zinc-500 hover:text-rose-400"
                />
            </div>
        </div>
    );
}

interface SidebarItemProps {
    icon: React.ReactNode;
    label: string;
    active?: boolean;
    textColor?: string;
    onClick?: () => void;
}

const SidebarItem = React.memo(function SidebarItem({
    icon,
    label,
    active = false,
    textColor,
    onClick,
}: SidebarItemProps) {
    return (
        <button
            onClick={onClick}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all w-full text-left ${
                active
                    ? "bg-white/[0.08] text-white"
                    : textColor || "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
            }`}
        >
            <span className={active ? "text-white" : "text-zinc-400"}>{icon}</span>
            <span className="truncate">{label}</span>
        </button>
    );
});
