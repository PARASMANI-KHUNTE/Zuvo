"use client";
import React, { useCallback, useEffect, useState } from "react";
import { ShoppingBag, MapPin, Plus, Search, Compass, Loader2, Tag } from "lucide-react";
import { useRouter } from "next/navigation";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useActingOrg } from "@/hooks/useActingOrg";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function MarketplacePage() {
    const router = useRouter();
    const { user } = useAuth();
    const { toast } = useToast();
    const actingOrg = useActingOrg();

    const [listings, setListings] = useState<any[]>([]);
    const [listingType, setListingType] = useState<"" | "sell" | "rent" | "service">("");
    const [q, setQ] = useState("");
    const [category, setCategory] = useState("");
    const [maxPrice, setMaxPrice] = useState("");
    const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
    const [radiusKm, setRadiusKm] = useState(25);
    const [loading, setLoading] = useState(true);

    const [createOpen, setCreateOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [form, setForm] = useState({
        listingType: "sell",
        title: "",
        description: "",
        category: "electronics",
        amount: "",
        currency: "USD",
        billingUnit: "one_time",
        city: "",
        neighborhood: "",
        lat: "",
        lng: "",
        imageUrl: "",
    });

    const loadListings = useCallback(async (signal?: AbortSignal) => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (listingType) params.set("listingType", listingType);
            if (q.trim()) params.set("q", q.trim());
            if (category.trim()) params.set("category", category.trim());
            if (maxPrice.trim()) params.set("maxPrice", maxPrice.trim());
            if (coords) {
                params.set("lat", String(coords.lat));
                params.set("lng", String(coords.lng));
                params.set("radiusKm", String(radiusKm));
            }
            const res = await apiClient.get(`/marketplace?${params.toString()}`, { signal });
            setListings(res.data?.data || []);
        } catch (err: any) {
            if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
            toast(err.response?.data?.message || "Failed to load marketplace listings", "error");
            setListings([]);
        } finally {
            setLoading(false);
        }
    }, [listingType, q, category, maxPrice, coords, radiusKm, toast]);

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
            loadListings(controller.signal);
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [loadListings]);

    const handleUseMyLocation = () => {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
            toast("Geolocation is unavailable in this browser.", "error");
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                toast("Location filter applied!", "success");
            },
            () => toast("Could not access browser location.", "error")
        );
    };

    const handleCreateListing = async (e: React.FormEvent) => {
        e.preventDefault();
        setCreating(true);
        try {
            const res = await apiClient.post("/marketplace", {
                listingType: form.listingType,
                title: form.title,
                description: form.description,
                category: form.category,
                pricing: {
                    amount: Number(form.amount) || 0,
                    currency: form.currency,
                    billingUnit: form.listingType === "sell" ? "one_time" : form.billingUnit,
                },
                media: form.imageUrl.trim() ? [{ url: form.imageUrl.trim() }] : [],
                location: {
                    ...(form.lat.trim() && form.lng.trim() && Number.isFinite(Number(form.lat)) && Number.isFinite(Number(form.lng))
                        ? { coordinates: [Number(form.lng), Number(form.lat)] }
                        : {}),
                    city: form.city,
                    neighborhood: form.neighborhood,
                },
            });
            if (res.data?.success) {
                toast("Listing published!", "success");
                setCreateOpen(false);
                router.push(`/marketplace/${res.data.data._id}`);
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to create listing", "error");
        } finally {
            setCreating(false);
        }
    };

    return (
        <ModuleGuard moduleId="marketplace">
            <div className="w-full max-w-6xl mx-auto space-y-6">
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300">
                            <ShoppingBag className="w-5 h-5" />
                        </div>
                        <div>
                            <h1 className="text-base font-semibold text-white">Zuvo Marketplace</h1>
                            <p className="text-xs text-zinc-400">Hyperlocal Buy, Sell, Rentals &amp; Services with semantic search &amp; in-chat deals.</p>
                        </div>
                    </div>
                    {user && (
                        <button
                            type="button"
                            onClick={() => setCreateOpen((v) => !v)}
                            className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 flex items-center gap-1.5"
                        >
                            <Plus className="w-3.5 h-3.5" /> Post Listing
                        </button>
                    )}
                </div>

                {createOpen && (
                    <form onSubmit={handleCreateListing} className="bg-[#111113]/90 border border-white/[0.12] rounded-xl p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <h2 className="text-sm font-semibold text-white">Create Marketplace Listing</h2>
                            {actingOrg.orgId && (
                                <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-300 text-[11px] font-semibold">
                                    Publishing as {actingOrg.orgName}
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <select
                                value={form.listingType}
                                onChange={(e) => setForm({ ...form, listingType: e.target.value })}
                                className="px-3 py-2 bg-zinc-900 border border-white/[0.1] rounded-lg text-xs text-white"
                            >
                                <option value="sell">Sell Item</option>
                                <option value="rent">For Rent</option>
                                <option value="service">Offer Service</option>
                            </select>
                            <input
                                required
                                placeholder="Title (e.g. 2BHK Furnished Apartment) *"
                                value={form.title}
                                onChange={(e) => setForm({ ...form, title: e.target.value })}
                                className="sm:col-span-2 px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                        </div>
                        <textarea
                            required
                            rows={2}
                            placeholder="Detailed condition, specs, or service scope *"
                            value={form.description}
                            onChange={(e) => setForm({ ...form, description: e.target.value })}
                            className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                        />
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                            <input
                                placeholder="Category (e.g. electronics)"
                                value={form.category}
                                onChange={(e) => setForm({ ...form, category: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                required
                                type="number"
                                min="0"
                                placeholder="Price *"
                                value={form.amount}
                                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <select
                                value={form.billingUnit}
                                onChange={(e) => setForm({ ...form, billingUnit: e.target.value })}
                                className="px-3 py-2 bg-zinc-900 border border-white/[0.1] rounded-lg text-xs text-white"
                            >
                                <option value="one_time">One-time</option>
                                <option value="hour">Per hour</option>
                                <option value="day">Per day</option>
                                <option value="month">Per month</option>
                            </select>
                            <input
                                placeholder="City"
                                value={form.city}
                                onChange={(e) => setForm({ ...form, city: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <input
                                placeholder="Photo URL (optional)"
                                value={form.imageUrl}
                                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                                className="px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-1.5 text-xs text-zinc-400">Cancel</button>
                            <button type="submit" disabled={creating} className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold">
                                {creating ? "Publishing..." : "Publish Listing"}
                            </button>
                        </div>
                    </form>
                )}

                {/* Search + Type Tabs + Geo Radius */}
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        {(["", "sell", "rent", "service"] as const).map((t) => (
                            <button
                                key={t || "all"}
                                type="button"
                                onClick={() => setListingType(t)}
                                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize ${
                                    listingType === t ? "bg-white text-black" : "bg-[#111113] border border-white/[0.08] text-zinc-400"
                                }`}
                            >
                                {t || "All Types"}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={handleUseMyLocation}
                            className={`ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
                                coords ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/35" : "bg-white/[0.05] text-zinc-300 border-white/[0.1]"
                            }`}
                        >
                            <Compass className="w-3.5 h-3.5" />
                            {coords ? `Within ${radiusKm}km` : "Near Me"}
                        </button>
                        {coords && (
                            <select
                                value={radiusKm}
                                onChange={(e) => setRadiusKm(Number(e.target.value))}
                                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs text-white"
                            >
                                {[5, 15, 25, 50, 100].map((r) => (
                                    <option key={r} value={r}>{r} km</option>
                                ))}
                            </select>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <div className="sm:col-span-2 relative">
                            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
                            <input
                                value={q}
                                onChange={(e) => setQ(e.target.value)}
                                placeholder='Try "2BHK furnished under 25k" or "MacBook"...'
                                className="w-full pl-8 pr-3 py-2 bg-[#111113] border border-white/[0.08] rounded-xl text-xs text-white"
                            />
                        </div>
                        <input
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            placeholder="Category filter..."
                            className="px-3 py-2 bg-[#111113] border border-white/[0.08] rounded-xl text-xs text-white"
                        />
                        <input
                            type="number"
                            value={maxPrice}
                            onChange={(e) => setMaxPrice(e.target.value)}
                            placeholder="Max price..."
                            className="px-3 py-2 bg-[#111113] border border-white/[0.08] rounded-xl text-xs text-white"
                        />
                    </div>
                </div>

                {loading ? (
                    <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>
                ) : listings.length === 0 ? (
                    <div className="bg-[#111113]/60 border border-white/[0.08] rounded-xl p-10 text-center text-xs text-zinc-500">
                        No active marketplace listings match your search yet.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {listings.map((item) => (
                            <button
                                key={item._id}
                                type="button"
                                onClick={() => router.push(`/marketplace/${item._id}`)}
                                className="text-left bg-[#111113]/80 border border-white/[0.08] hover:border-amber-500/40 rounded-xl p-4 space-y-2.5 transition-all"
                            >
                                <div className="flex items-center justify-between text-[10px]">
                                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold uppercase">
                                        {item.listingType} · {item.category}
                                    </span>
                                    {typeof item.distanceKm === "number" && (
                                        <span className="text-emerald-400 font-semibold">{item.distanceKm} km away</span>
                                    )}
                                </div>
                                <h3 className="text-sm font-semibold text-white line-clamp-1">{item.title}</h3>
                                <p className="text-xs text-zinc-400 line-clamp-2">{item.description}</p>
                                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                                    <span className="text-sm font-bold text-white flex items-center gap-1">
                                        <Tag className="w-3.5 h-3.5 text-emerald-400" />
                                        {item.pricing?.currency || "USD"} {item.pricing?.amount}
                                        {item.pricing?.billingUnit !== "one_time" ? `/${item.pricing?.billingUnit}` : ""}
                                    </span>
                                    <span className="text-[11px] text-zinc-500 flex items-center gap-0.5">
                                        <MapPin className="w-3 h-3" /> {item.location?.city || "Local"}
                                    </span>
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </ModuleGuard>
    );
}
