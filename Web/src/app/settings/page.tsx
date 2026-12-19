"use client";
import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
    User, Camera, Lock, Bell, Palette, LayoutGrid,
    Globe, Trash2, CheckCircle2, AlertTriangle,
    Loader2, Twitter, Instagram, Github, MapPin, AlertCircle, Save, Briefcase
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useConfirm } from "@/context/ConfirmationContext";
import { useRouter } from "next/navigation";
import apiClient from "@/lib/api";
import { safeImageSrc } from "@/lib/media";
import { uploadMediaFile } from "@/lib/mediaUpload";
import BlockedUsersPanel from "@/app/components/settings/BlockedUsersPanel";
import NotificationPrefsPanel from "@/app/components/settings/NotificationPrefsPanel";
import AppearancePanel from "@/app/components/settings/AppearancePanel";
import WorkspacePanel from "@/app/components/settings/WorkspacePanel";
import CareerProfilePanel from "@/app/components/settings/CareerProfilePanel";
import imageCompression from "browser-image-compression";

const compressImage = async (file: File): Promise<File> => {
    const options = {
        maxSizeMB: 1,
        maxWidthOrHeight: 1920,
        useWebWorker: true,
        fileType: file.type as string,
    };
    try {
        return await imageCompression(file, options);
    } catch {
        return file; // fallback to original if compression fails
    }
};

const SETTINGS_TABS = [
    { id: "account", label: "Account Overview", icon: User },
    { id: "career", label: "Career & Portfolio", icon: Briefcase },
    { id: "workspace", label: "Customize Workspace", icon: LayoutGrid },
    { id: "appearance", label: "Appearance & Theme", icon: Palette },
    { id: "privacy", label: "Privacy & Security", icon: Lock },
    { id: "notifications", label: "Notifications", icon: Bell },
];

export default function SettingsPage() {
    const router = useRouter();
    const { user, loading: authLoading, setUser, logout, isAuthenticated } = useAuth();
    const { toast } = useToast();
    const { confirm } = useConfirm();
    const [activeTab, setActiveTab] = useState("account");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const tabParam = new URLSearchParams(window.location.search).get("tab");
        if (tabParam && SETTINGS_TABS.some((t) => t.id === tabParam)) {
            setActiveTab(tabParam);
        }
    }, []);
    const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const bannerInputRef = useRef<HTMLInputElement>(null);

    // Change password state
    const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
    const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(user?.twoFactorEnabled));
    const [twoFactorSetup, setTwoFactorSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
    const [twoFactorCode, setTwoFactorCode] = useState("");
    const [twoFactorBusy, setTwoFactorBusy] = useState(false);
    const [pwSaving, setPwSaving] = useState(false);
    const [pwStatus, setPwStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [formData, setFormData] = useState({
        name: "",
        username: "",
        bio: "",
        website: "",
        location: "",
        socials: {
            twitter: "",
            instagram: "",
            github: ""
        },
        isPrivate: false
    });

    useEffect(() => {
        if (!authLoading && !isAuthenticated) {
            router.push("/auth/login");
        }
    }, [authLoading, isAuthenticated, router]);

    // Support deep links such as /settings?tab=notifications
    useEffect(() => {
        const tab = new URLSearchParams(window.location.search).get("tab");
        if (tab && SETTINGS_TABS.some(t => t.id === tab)) {
            setActiveTab(tab);
        }
    }, []);

    useEffect(() => {
        if (user) {
            setTwoFactorEnabled(Boolean(user.twoFactorEnabled));
            setFormData({
                name: user.name || "",
                username: user.username || "",
                bio: user.bio || "",
                website: user.website || "",
                location: user.location || "",
                socials: {
                    twitter: user.socials?.twitter || "",
                    instagram: user.socials?.instagram || "",
                    github: user.socials?.github || ""
                },
                isPrivate: user.isPrivate || false
            });
        }
    }, [user]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setStatus(null);

        try {
            const res = await apiClient.put("/auth/profile", formData);
            if (res.data.success) {
                setUser({ ...user, ...res.data.data });
                setStatus({ type: "success", message: "Profile updated successfully!" });
            }
        } catch (err: any) {
            setStatus({ type: "error", message: err.response?.data?.message || "Failed to update profile" });
        } finally {
            setSaving(false);
        }
    };

    const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSaving(true);
        setStatus(null);

        try {
            const compressed = await compressImage(file);
            const uploaded = await uploadMediaFile(compressed);
            const avatarUrl = uploaded.url;
            await apiClient.put("/auth/profile", { avatar: avatarUrl });

            setUser({ ...user, avatar: avatarUrl });
            setStatus({ type: "success", message: "Avatar updated!" });
        } catch (err) {
            setStatus({ type: "error", message: "Failed to upload avatar" });
        } finally {
            setSaving(false);
        }
    };

    const handleBannerChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSaving(true);
        setStatus(null);

        try {
            const compressed = await compressImage(file);
            const uploaded = await uploadMediaFile(compressed);
            const bannerUrl = uploaded.url;
            await apiClient.put("/auth/profile", { banner: bannerUrl });

            setUser({ ...user, banner: bannerUrl });
            setStatus({ type: "success", message: "Header image updated!" });
        } catch (err) {
            setStatus({ type: "error", message: "Failed to upload header image" });
        } finally {
            setSaving(false);
        }
    };

    const handleSavePrivacy = async (privateValue: boolean) => {
        setFormData(prev => ({ ...prev, isPrivate: privateValue }));
        try {
            const res = await apiClient.put("/auth/profile", { isPrivate: privateValue });
            if (res.data.success) {
                setUser({ ...user, isPrivate: privateValue });
            }
        } catch (err) {
            console.error("Failed to update privacy", err);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        const { currentPassword, newPassword, confirmPassword } = pwForm;
        if (newPassword !== confirmPassword) {
            setPwStatus({ type: "error", message: "New passwords do not match." });
            return;
        }
        setPwSaving(true);
        setPwStatus(null);
        try {
            await apiClient.put("/auth/change-password", { currentPassword, newPassword });
            setPwStatus({ type: "success", message: "Password changed successfully!" });
            setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        } catch (err: any) {
            setPwStatus({ type: "error", message: err.response?.data?.message || "Failed to change password." });
        } finally {
            setPwSaving(false);
        }
    };

    const handleDeleteAccount = async () => {
        const result = await confirm({
            title: "Delete Account",
            message: "Are you sure you want to delete your account? This action is irreversible and all your data will be queued for deletion (GDPR compliant).",
            confirmText: "Delete My Account",
            type: "danger"
        });

        if (result) {
            try {
                const res = await apiClient.delete("/auth/profile");
                if (res.data.success) {
                    toast("Account successfully marked for deletion.", "success");
                    logout();
                    window.location.href = "/";
                }
            } catch (err: any) {
                toast(err.response?.data?.message || "Failed to delete account", "error");
            }
        }
    };

    if (authLoading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <p className="text-slate-500 font-medium">Loading settings...</p>
            </div>
        );
    }

    return (
        <div className="w-full max-w-4xl mx-auto flex flex-col md:flex-row gap-6 items-start">

            {/* Left Sidebar Nav */}
            <div className="w-full md:w-56 bg-[#111113]/80 backdrop-blur-xl border border-white/[0.08] p-2.5 rounded-xl flex-shrink-0">
                <h1 className="text-sm font-semibold text-white mb-3 px-2">Settings</h1>
                <nav className="flex flex-col gap-0.5">
                    {SETTINGS_TABS.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all font-medium text-xs w-full text-left ${isActive
                                    ? "bg-white/[0.08] text-white font-semibold"
                                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                                    }`}
                            >
                                <Icon className="w-4 h-4" />
                                {tab.label}
                            </button>
                        );
                    })}
                </nav>
            </div>

            {/* Right Content Area */}
            <div className="flex-1 w-full space-y-6">

                {activeTab === "account" && (
                    <div className="space-y-6">
                        <div className="bg-[#111113]/80 backdrop-blur-xl overflow-hidden rounded-xl border border-white/[0.08] relative">
                            <div className="h-36 sm:h-44 w-full relative group bg-zinc-900">
                                {safeImageSrc(user?.banner, "") ? (
                                    <Image
                                        src={safeImageSrc(user?.banner, "")}
                                        alt="Banner"
                                        fill
                                        unoptimized
                                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                                    />
                                ) : (
                                    <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-950" />
                                )}
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer" onClick={() => bannerInputRef.current?.click()}>
                                    <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-4 py-2 rounded-full border border-white/20 text-white text-sm font-bold">
                                        <Camera className="w-4 h-4" />
                                        Change Cover
                                    </div>
                                </div>
                                <input type="file" ref={bannerInputRef} hidden onChange={handleBannerChange} accept="image/*" />
                            </div>

                            <div className="p-6 md:p-8 pt-0 relative">
                                <div className="relative -mt-12 mb-6 flex items-end justify-between">
                                    <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                                        <Image
                                            src={safeImageSrc(user?.avatar, "https://api.dicebear.com/7.x/avataaars/svg?seed=me")}
                                            alt="Avatar"
                                            width={112}
                                            height={112}
                                            unoptimized
                                            className="w-28 h-28 rounded-2xl border-4 border-[#020617] object-cover group-hover:brightness-75 transition-all bg-slate-900 shadow-2xl"
                                        />
                                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-white pointer-events-none">
                                            <Camera className="w-6 h-6" />
                                        </div>
                                        <input type="file" ref={fileInputRef} hidden onChange={handleAvatarChange} accept="image/*" />
                                    </div>
                                    <div className="pb-2">
                                        <h3 className="text-2xl font-black text-white">{formData.name || "Anonymous User"}</h3>
                                        <p className="text-slate-400 font-medium">@{formData.username}</p>
                                    </div>
                                </div>

                                <form className="space-y-8" onSubmit={handleSave}>
                                    <div className="space-y-6">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-2">
                                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                                    <User className="w-3 h-3 text-primary" /> Display Name
                                                </label>
                                                <input
                                                    type="text"
                                                    value={formData.name}
                                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                                    className="form-input focus:ring-2 focus:ring-primary/20 transition-all border-white/10"
                                                    placeholder="Enter your name"
                                                />
                                            </div>
                                            <div className="space-y-2 opacity-60 group">
                                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">Username</label>
                                                <input
                                                    type="text"
                                                    value={formData.username}
                                                    disabled
                                                    className="form-input cursor-not-allowed bg-black/20"
                                                />
                                                <p className="text-[10px] text-slate-500 italic mt-1">Username cannot be changed currently.</p>
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">Bio</label>
                                            <textarea
                                                rows={3}
                                                value={formData.bio}
                                                onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                                                className="form-input resize-none focus:ring-2 focus:ring-primary/20 transition-all border-white/10"
                                                placeholder="Tell us about yourself..."
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-2">
                                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                                    <MapPin className="w-3 h-3 text-primary" /> Location
                                                </label>
                                                <input
                                                    type="text"
                                                    value={formData.location}
                                                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                                                    className="form-input border-white/10"
                                                    placeholder="San Francisco, CA"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                                    <Globe className="w-3 h-3 text-primary" /> Website
                                                </label>
                                                <input
                                                    type="url"
                                                    value={formData.website}
                                                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                                                    className="form-input border-white/10"
                                                    placeholder="https://yourwebsite.com"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-6 pt-6 border-t border-white/5">
                                        <h4 className="text-sm font-bold text-white uppercase tracking-widest">Social Presence</h4>
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                            <div className="relative group">
                                                <Twitter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 group-focus-within:text-sky-500 transition-colors" />
                                                <input
                                                    type="text"
                                                    value={formData.socials.twitter}
                                                    onChange={(e) => setFormData({ ...formData, socials: { ...formData.socials, twitter: e.target.value } })}
                                                    className="form-input pl-10 border-white/10"
                                                    placeholder="Twitter handle"
                                                />
                                            </div>
                                            <div className="relative group">
                                                <Instagram className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 group-focus-within:text-pink-500 transition-colors" />
                                                <input
                                                    type="text"
                                                    value={formData.socials.instagram}
                                                    onChange={(e) => setFormData({ ...formData, socials: { ...formData.socials, instagram: e.target.value } })}
                                                    className="form-input pl-10 border-white/10"
                                                    placeholder="Instagram handle"
                                                />
                                            </div>
                                            <div className="relative group">
                                                <Github className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 group-focus-within:text-white transition-colors" />
                                                <input
                                                    type="text"
                                                    value={formData.socials.github}
                                                    onChange={(e) => setFormData({ ...formData, socials: { ...formData.socials, github: e.target.value } })}
                                                    className="form-input pl-10 border-white/10"
                                                    placeholder="Github username"
                                                />
                                            </div>
                                        </div>
                                    </div>



                                    {status && (
                                        <div className={`p-4 rounded-2xl flex items-center gap-3 text-sm transition-all duration-300 ${status.type === 'success' ? 'bg-green-500/10 text-green-500 border border-green-500/20' : 'bg-red-500/10 text-red-500 border border-red-500/20'}`}>
                                            {status.type === 'success' ? <CheckCircle2 className="w-5 h-5 font-bold" /> : <AlertCircle className="w-5 h-5 font-bold" />}
                                            <span className="font-bold">{status.message}</span>
                                        </div>
                                    )}

                                    <div className="pt-4 flex justify-end">
                                        <button
                                            type="submit"
                                            disabled={saving}
                                            className="btn-primary w-full md:w-auto px-10 py-3 rounded-2xl flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-primary/20 transition-all font-black uppercase tracking-wider text-sm"
                                        >
                                            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Save className="w-5 h-5" /> Save Profile</>}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>

                        {/* Change Password Section */}
                        <div className="glass-panel p-6 md:p-8 rounded-2xl border border-white/5">
                            <h2 className="text-lg font-bold text-white border-b border-white/10 pb-4 mb-6 flex items-center gap-2"><Lock className="w-4 h-4 text-primary" /> Change Password</h2>
                            <form className="space-y-4" onSubmit={handleChangePassword}>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Current Password</label>
                                    <input type="password" value={pwForm.currentPassword} onChange={e => setPwForm({ ...pwForm, currentPassword: e.target.value })} className="form-input" placeholder="••••••••" required />
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">New Password</label>
                                        <input type="password" value={pwForm.newPassword} onChange={e => setPwForm({ ...pwForm, newPassword: e.target.value })} className="form-input" placeholder="Min. 6 characters" required minLength={6} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Confirm New Password</label>
                                        <input type="password" value={pwForm.confirmPassword} onChange={e => setPwForm({ ...pwForm, confirmPassword: e.target.value })} className="form-input" placeholder="Repeat new password" required minLength={6} />
                                    </div>
                                </div>
                                {pwStatus && (
                                    <div className={`p-3 rounded-xl flex items-center gap-2 text-sm ${pwStatus.type === 'success' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'}`}>
                                        {pwStatus.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                                        {pwStatus.message}
                                    </div>
                                )}
                                <div className="pt-4 border-t border-white/10 flex justify-end">
                                    <button type="submit" disabled={pwSaving} className="btn-primary w-full md:w-auto px-8 py-2.5 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50">
                                        {pwSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Lock className="w-4 h-4" /> Update Password</>}
                                    </button>
                                </div>
                            </form>
                        </div>

                        {/* Danger Zone */}
                        <div className="glass-panel p-6 rounded-2xl border border-rose-500/20 bg-rose-500/5 mt-8">
                            <div className="flex items-center gap-3 mb-2">
                                <Trash2 className="w-5 h-5 text-rose-500" />
                                <h2 className="text-rose-500 font-bold text-lg">Danger Zone</h2>
                            </div>
                            <p className="text-sm text-slate-400 mb-6 max-w-lg">
                                Once you delete your account, there is no going back. Please be certain.
                                Your data will be queued for removal in compliance with GDPR.
                            </p>
                            <button
                                onClick={handleDeleteAccount}
                                className="px-6 py-2.5 text-sm font-bold text-rose-500 border border-rose-500/30 rounded-xl hover:bg-rose-500 hover:text-white hover:border-rose-500 transition-all active:scale-95"
                            >
                                Delete Account
                            </button>
                        </div>
                    </div>
                )}

                {activeTab === "privacy" && (
                    <div className="glass-panel p-8 rounded-2xl border border-white/5 space-y-6">
                        <h2 className="text-lg font-bold text-white border-b border-white/10 pb-4 mb-6">Privacy & Security</h2>
                        <div className="space-y-4">
                            <div className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-white/5 hover:bg-white/10 transition-colors">
                                <div>
                                    <p className="font-bold text-slate-200">Private Account</p>
                                    <p className="text-xs text-slate-500">Only people you approve can see your posts.</p>
                                </div>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={Boolean(formData.isPrivate)}
                                    aria-label="Private Account"
                                    onClick={() => handleSavePrivacy(!formData.isPrivate)}
                                    className={`w-12 h-6 rounded-full relative transition-colors duration-300 ${formData.isPrivate ? "bg-emerald-500" : "bg-slate-700"}`}
                                >
                                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 ${formData.isPrivate ? "right-1" : "left-1"}`} />
                                </button>
                            </div>
                            <div className="p-4 bg-white/5 rounded-xl border border-white/5 space-y-4">
                                <div className="flex items-center justify-between gap-4">
                                    <div>
                                        <p className="font-bold text-slate-200">Two-Factor Authentication (TOTP)</p>
                                        <p className="text-xs text-slate-500">
                                            {twoFactorEnabled
                                                ? "Your account is protected with an authenticator app."
                                                : "Add an extra layer of security with any TOTP authenticator app."}
                                        </p>
                                    </div>
                                    {!twoFactorSetup && (
                                        <button
                                            type="button"
                                            disabled={twoFactorBusy}
                                            onClick={async () => {
                                                setTwoFactorBusy(true);
                                                try {
                                                    if (twoFactorEnabled) {
                                                        setTwoFactorSetup({ secret: "", otpauthUrl: "" });
                                                    } else {
                                                        const res = await apiClient.post("/auth/2fa/setup");
                                                        setTwoFactorSetup(res.data?.data || null);
                                                    }
                                                } catch (err: any) {
                                                    toast(err.response?.data?.message || "Could not start 2FA setup", "error");
                                                } finally {
                                                    setTwoFactorBusy(false);
                                                }
                                            }}
                                            className={`text-xs font-bold px-4 py-2 rounded-lg transition-colors ${
                                                twoFactorEnabled
                                                    ? "text-rose-400 bg-rose-500/10 hover:bg-rose-500/20"
                                                    : "text-primary bg-primary/10 hover:bg-primary/20"
                                            }`}
                                        >
                                            {twoFactorEnabled ? "Disable 2FA" : "Enable"}
                                        </button>
                                    )}
                                </div>

                                {twoFactorSetup && (
                                    <div className="p-4 rounded-xl bg-black/30 border border-white/10 space-y-3">
                                        {!twoFactorEnabled && twoFactorSetup.secret && (
                                            <div className="space-y-1.5">
                                                <p className="text-xs text-zinc-300 font-medium">
                                                    Add this setup key to Google Authenticator / 1Password / Authy:
                                                </p>
                                                <code className="block text-xs font-mono bg-white/[0.06] px-3 py-2 rounded-lg text-emerald-300 break-all select-all">
                                                    {twoFactorSetup.secret}
                                                </code>
                                            </div>
                                        )}
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                maxLength={6}
                                                placeholder="Enter 6-digit code"
                                                value={twoFactorCode}
                                                onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                                className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 w-44 focus:outline-none focus:border-white/30"
                                            />
                                            <button
                                                type="button"
                                                disabled={twoFactorBusy || twoFactorCode.length !== 6}
                                                onClick={async () => {
                                                    setTwoFactorBusy(true);
                                                    try {
                                                        const endpoint = twoFactorEnabled ? "/auth/2fa/disable" : "/auth/2fa/verify";
                                                        await apiClient.post(endpoint, { code: twoFactorCode });
                                                        const nextState = !twoFactorEnabled;
                                                        setTwoFactorEnabled(nextState);
                                                        setTwoFactorSetup(null);
                                                        setTwoFactorCode("");
                                                        if (user) setUser({ ...user, twoFactorEnabled: nextState });
                                                        toast(nextState ? "Two-factor authentication enabled!" : "Two-factor authentication disabled.", "success");
                                                    } catch (err: any) {
                                                        toast(err.response?.data?.message || "Invalid 2FA code", "error");
                                                    } finally {
                                                        setTwoFactorBusy(false);
                                                    }
                                                }}
                                                className="btn-primary !py-2 !px-4 text-xs disabled:opacity-50"
                                            >
                                                {twoFactorEnabled ? "Confirm Disable" : "Verify & Enable"}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setTwoFactorSetup(null);
                                                    setTwoFactorCode("");
                                                }}
                                                className="btn-secondary !py-2 !px-3 text-xs"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <BlockedUsersPanel />
                    </div>
                )}

                {activeTab === "notifications" && (
                    <NotificationPrefsPanel />
                )}

                {activeTab === "workspace" && (
                    <WorkspacePanel />
                )}

                {activeTab === "appearance" && (
                    <AppearancePanel />
                )}

                {activeTab === "career" && (
                    <CareerProfilePanel />
                )}

            </div>
        </div>
    );
}
