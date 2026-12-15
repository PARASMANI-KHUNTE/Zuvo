"use client";
import React from "react";
import Link from "next/link";
import { Building2, ArrowLeftRight, ExternalLink } from "lucide-react";
import { setActiveOrgContext } from "@/lib/api";
import { useActingOrg } from "@/hooks/useActingOrg";
import { useToast } from "@/context/ToastContext";

export default function ActingOrgBanner() {
    const actingOrg = useActingOrg();
    const { toast } = useToast();

    if (!actingOrg.orgId) return null;

    return (
        <div className="mb-4 rounded-xl bg-gradient-to-r from-sky-500/15 via-indigo-500/10 to-transparent border border-sky-500/35 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 flex-shrink-0">
                    <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-white truncate">
                            Acting as {actingOrg.orgName}
                        </span>
                        {actingOrg.role && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold uppercase">
                                {actingOrg.role}
                            </span>
                        )}
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate">
                        New posts, live streams, jobs &amp; marketplace listings publish under {actingOrg.orgName}.
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
                <Link
                    href={actingOrg.slug ? `/orgs/${actingOrg.slug}` : "/orgs"}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-white flex items-center gap-1 transition-colors"
                >
                    <span>Org Studio</span>
                    <ExternalLink className="w-3 h-3" />
                </Link>
                <button
                    type="button"
                    onClick={() => {
                        setActiveOrgContext(null, null);
                        toast("Switched back to Personal profile", "info");
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                >
                    <ArrowLeftRight className="w-3 h-3" /> Switch to Personal
                </button>
            </div>
        </div>
    );
}
