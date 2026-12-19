"use client";
import React, { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import Navbar from "./Navbar";
import Sidebar from "./Sidebar";
import ActingOrgBanner from "./ActingOrgBanner";
import { ModalProvider, useModals } from "@/context/ModalContext";
import { CallProvider } from "@/context/CallContext";
import ComposeModal from "./ComposeModal";
import Image from "next/image";
import Link from "next/link";
import { Home, Compass, Bell, User, Search, Plus, MoreHorizontal, Bookmark, MessageSquare, Settings, Shield, LogOut, X, Users, Building2, Briefcase, ShoppingBag, Radio, Tv } from "lucide-react";
import { safeImageSrc } from "@/lib/media";

export default function LayoutWrapper({ children }: { children: React.ReactNode }) {
    const { isAuthenticated, loading, user, logout } = useAuth();
    const pathname = usePathname();

    const isAuthPage = pathname?.startsWith("/auth");
    const isShortsPage = pathname === "/shorts";

    return (
        <ModalProvider>
          <CallProvider>
            {!isAuthPage && !isShortsPage && <Navbar />}

            {/* Mobile Bottom Nav */}
            {!isAuthPage && !loading && isAuthenticated && !isShortsPage && (
                <MobileNav user={user} pathname={pathname} onLogout={logout} />
            )}

            {isAuthPage || isShortsPage ? (
                // Auth & Shorts take direct full container
                <div className="min-h-screen">
                    {children}
                </div>
            ) : (
                // Standard responsive app shell
                <div className="min-h-screen pt-16 pb-20 lg:pb-10">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                        <div className="flex justify-center gap-6 lg:gap-8">
                            {/* Left Navigation Column - Sticky */}
                            {!loading && isAuthenticated && (
                                <aside className="hidden lg:block w-56 xl:w-60 flex-shrink-0">
                                    <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto no-scrollbar">
                                        <Sidebar />
                                    </div>
                                </aside>
                            )}

                            {/* Main Content Area */}
                            <main className="flex-1 min-w-0 max-w-full">
                                {!loading && isAuthenticated && <ActingOrgBanner />}
                                {children}
                            </main>
                        </div>
                    </div>
                </div>
            )}

            {/* Global Modals */}
            <ComposeModal />

            {/* Minimalist Ambient Backdrop */}
            <div className="fixed inset-0 -z-10 bg-background pointer-events-none" />
            <div className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[400px] -z-10 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,_rgba(255,255,255,0.02),_transparent)] pointer-events-none" />
          </CallProvider>
        </ModalProvider>
    );
}

// Inline Mobile Bottom Nav Component
function MobileNav({ user, pathname, onLogout }: { user: any; pathname: string | null; onLogout: () => void }) {
    const { openModal } = useModals();
    const { isModuleEnabled } = useWorkspace();
    const router = useRouter();
    const [moreOpen, setMoreOpen] = useState(false);

    const handleLogout = async () => {
        setMoreOpen(false);
        await onLogout();
        router.push("/");
    };

    return (
        <>
            {moreOpen && (
                <div
                    className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end"
                    onClick={() => setMoreOpen(false)}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Mobile navigation menu"
                >
                    <div
                        className="w-full bg-[#111113] border-t border-white/[0.1] rounded-t-2xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-2"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">More</span>
                            <button
                                type="button"
                                onClick={() => setMoreOpen(false)}
                                aria-label="Close navigation menu"
                                className="p-1 text-zinc-400 hover:text-white"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            {isModuleEnabled("chat") && (
                            <Link
                                href="/messages"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <MessageSquare className="w-4 h-4 text-zinc-400" /> Messages
                            </Link>
                            )}
                            {(isModuleEnabled("feed") || isModuleEnabled("explore")) && (
                            <Link
                                href="/saved"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <Bookmark className="w-4 h-4 text-zinc-400" /> Saved
                            </Link>
                            )}
                            {isModuleEnabled("shorts") && (
                            <Link
                                href="/shorts"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
                                    <path d="m10 8 6 4-6 4V8Z" />
                                    <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
                                </svg> Shorts
                            </Link>
                            )}
                            {isModuleEnabled("communities") && (
                            <Link
                                href="/communities"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <Users className="w-4 h-4 text-zinc-400" /> Communities
                            </Link>
                            )}
                            {isModuleEnabled("business_tools") && (
                            <Link
                                href="/orgs"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <Building2 className="w-4 h-4 text-zinc-400" /> Organizations
                            </Link>
                            )}
                            {isModuleEnabled("jobs") && (
                            <Link
                                href="/jobs"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <Briefcase className="w-4 h-4 text-zinc-400" /> Jobs
                            </Link>
                            )}
                            {isModuleEnabled("marketplace") && (
                            <Link
                                href="/marketplace"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <ShoppingBag className="w-4 h-4 text-zinc-400" /> Marketplace
                            </Link>
                            )}
                            {isModuleEnabled("live") && (
                            <Link
                                href="/live"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <Tv className="w-4 h-4 text-zinc-400" /> Live
                            </Link>
                            )}
                            {isModuleEnabled("calls") && (
                            <Link
                                href="/spaces"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <Radio className="w-4 h-4 text-zinc-400" /> Spaces
                            </Link>
                            )}
                            <Link
                                href="/settings?tab=workspace"
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                            >
                                <Settings className="w-4 h-4 text-zinc-400" /> Workspace &amp; Settings
                            </Link>
                            {user?.username && (
                                <Link
                                    href={`/profile/${user.username}`}
                                    onClick={() => setMoreOpen(false)}
                                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200"
                                >
                                    <User className="w-4 h-4 text-zinc-400" /> Profile
                                </Link>
                            )}
                            {user?.role === "admin" && (
                                <Link
                                    href="/admin"
                                    onClick={() => setMoreOpen(false)}
                                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-xs text-emerald-300"
                                >
                                    <Shield className="w-4 h-4" /> Admin Console
                                </Link>
                            )}
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-400 text-left col-span-2"
                            >
                                <LogOut className="w-4 h-4" /> Logout
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#09090b]/90 backdrop-blur-xl border-t border-white/[0.08] px-3 py-2 flex items-center justify-around pb-[max(0.6rem,env(safe-area-inset-bottom))]">
                {isModuleEnabled("feed") && (
                <Link
                    href="/"
                    aria-label="Home"
                    className={`p-2 rounded-lg transition-colors ${pathname === "/" ? "text-white bg-white/[0.08]" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                    <Home className="w-5 h-5" />
                </Link>
                )}
                {isModuleEnabled("explore") && (
                <Link
                    href="/explore"
                    aria-label="Explore"
                    className={`p-2 rounded-lg transition-colors ${pathname === "/explore" ? "text-white bg-white/[0.08]" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                    <Compass className="w-5 h-5" />
                </Link>
                )}
                {isModuleEnabled("explore") && (
                <Link
                    href="/search"
                    aria-label="Search"
                    className={`p-2 rounded-lg transition-colors ${pathname === "/search" ? "text-white bg-white/[0.08]" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                    <Search className="w-5 h-5" />
                </Link>
                )}
                {isModuleEnabled("feed") && (
                <button
                    type="button"
                    onClick={() => openModal("compose")}
                    aria-label="New post"
                    className="p-2 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 transition-colors"
                >
                    <Plus className="w-5 h-5" />
                </button>
                )}
                {isModuleEnabled("chat") && !isModuleEnabled("feed") && (
                <Link
                    href="/messages"
                    aria-label="Messages"
                    className={`p-2 rounded-lg transition-colors ${pathname === "/messages" ? "text-white bg-white/[0.08]" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                    <MessageSquare className="w-5 h-5" />
                </Link>
                )}
                <Link
                    href="/notifications"
                    aria-label="Notifications"
                    className={`p-2 rounded-lg transition-colors ${pathname === "/notifications" ? "text-white bg-white/[0.08]" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                    <Bell className="w-5 h-5" />
                </Link>
                <button
                    type="button"
                    onClick={() => setMoreOpen(true)}
                    aria-label="More navigation links"
                    className={`p-2 rounded-lg transition-colors flex items-center gap-1 ${moreOpen ? "text-white bg-white/[0.08]" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                    {safeImageSrc(user?.avatar, "") ? (
                        <div className="w-5 h-5 rounded-full overflow-hidden bg-zinc-800 border border-white/10 relative">
                            <Image src={safeImageSrc(user?.avatar, "")} alt="menu" fill unoptimized className="object-cover" />
                        </div>
                    ) : (
                        <MoreHorizontal className="w-5 h-5" />
                    )}
                </button>
            </div>
        </>
    );
}
