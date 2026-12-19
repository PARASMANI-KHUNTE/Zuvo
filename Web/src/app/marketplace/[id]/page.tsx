"use client";
import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { MapPin, MessageSquare, Bookmark, Star, ShieldCheck, Loader2, Tag } from "lucide-react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import ModuleGuard from "@/app/components/ModuleGuard";

export default function MarketplaceDetailPage() {
    const { id } = useParams();
    const router = useRouter();
    const { user } = useAuth();
    const { toast } = useToast();

    const [listing, setListing] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [offerOpen, setOfferOpen] = useState(false);
    const [offerAmount, setOfferAmount] = useState("");
    const [bookingDates, setBookingDates] = useState("");
    const [offerNote, setOfferNote] = useState("");
    const [reviewRating, setReviewRating] = useState(5);
    const [reviewComment, setReviewComment] = useState("");

    const loadListing = useCallback(async () => {
        if (!id) return;
        setLoading(true);
        try {
            const res = await apiClient.get(`/marketplace/${id}`);
            const data = res.data?.data;
            setListing(data);
            if (data?.pricing?.amount !== undefined) {
                setOfferAmount(String(data.pricing.amount));
            }
        } catch {
            setListing(null);
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        loadListing();
    }, [loadListing]);

    const viewerId = (user?._id || user?.id || "").toString();
    const isSeller = Boolean(viewerId && listing?.sellerId?.toString() === viewerId);

    const handleChatSeller = async () => {
        try {
            const res = await apiClient.post(`/marketplace/${listing._id}/chat`);
            const convId = res.data?.data?._id;
            router.push(convId ? `/messages?conv=${convId}` : "/messages");
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not open chat", "error");
        }
    };

    const handleSubmitOffer = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const res = await apiClient.post(`/marketplace/${listing._id}/offers`, {
                amount: Number(offerAmount),
                bookingDates,
                note: offerNote,
            });
            if (res.data?.success) {
                toast("Sent inside Zuvo Chat!", "success");
                setOfferOpen(false);
                const convId = res.data.data?.conversation?._id;
                router.push(convId ? `/messages?conv=${convId}` : "/messages");
            }
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to send offer", "error");
        }
    };

    const handleStatusChange = async (availability: string) => {
        try {
            await apiClient.patch(`/marketplace/${listing._id}`, { availability });
            toast(`Listing marked ${availability}`, "success");
            loadListing();
        } catch (err: any) {
            toast(err.response?.data?.message || "Failed to update listing", "error");
        }
    };

    const handleSubmitReview = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            await apiClient.post(`/marketplace/${listing._id}/reviews`, {
                rating: reviewRating,
                comment: reviewComment,
            });
            toast("Review submitted!", "success");
            setReviewComment("");
            loadListing();
        } catch (err: any) {
            toast(err.response?.data?.message || "Could not submit review", "error");
        }
    };

    if (loading) {
        return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>;
    }

    if (!listing) {
        return <div className="text-center py-16 text-xs text-zinc-400">Listing not found.</div>;
    }

    return (
        <ModuleGuard moduleId="marketplace">
            <div className="w-full max-w-4xl mx-auto space-y-6">
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-2xl p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1.5">
                            <div className="flex items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-bold uppercase">
                                    {listing.listingType} · {listing.category}
                                </span>
                                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${listing.availability === "active" ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}>
                                    {listing.availability}
                                </span>
                            </div>
                            <h1 className="text-xl font-bold text-white">{listing.title}</h1>
                            <p className="text-xs text-zinc-400 flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5" /> {listing.location?.label || listing.location?.city || "Local Pickup"}
                            </p>
                        </div>

                        <div className="text-right">
                            <p className="text-2xl font-extrabold text-white flex items-center gap-1.5">
                                <Tag className="w-5 h-5 text-emerald-400" />
                                {listing.pricing?.currency} {listing.pricing?.amount}
                            </p>
                            {listing.pricing?.billingUnit !== "one_time" && (
                                <p className="text-xs text-zinc-400">per {listing.pricing?.billingUnit}</p>
                            )}
                        </div>
                    </div>

                    <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">{listing.description}</p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/[0.08]">
                        <div className="flex items-center gap-2 text-xs text-zinc-300">
                            <ShieldCheck className="w-4 h-4 text-sky-400" />
                            <span>Seller: <strong>{listing.seller?.name || "Member"}</strong></span>
                            {listing.sellerStats?.avgRating ? (
                                <span className="text-amber-300 flex items-center gap-0.5">
                                    <Star className="w-3.5 h-3.5 fill-amber-300" /> {listing.sellerStats.avgRating} ({listing.sellerStats.reviewsCount})
                                </span>
                            ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {user && (
                                <button
                                    type="button"
                                    onClick={async () => {
                                        try {
                                            await apiClient.post(`/marketplace/${listing._id}/save`);
                                            loadListing();
                                        } catch (err: any) {
                                            toast(err.response?.data?.message || "Failed to update saved state", "error");
                                        }
                                    }}
                                    className="px-3.5 py-2 rounded-lg bg-white/[0.06] border border-white/[0.1] text-xs text-white flex items-center gap-1.5"
                                >
                                    <Bookmark className="w-3.5 h-3.5" /> {listing.isSaved ? "Saved" : "Save"}
                                </button>
                            )}
                            {user && !isSeller && listing.availability === "active" && (
                                <>
                                    <button
                                        type="button"
                                        onClick={handleChatSeller}
                                        className="px-3.5 py-2 rounded-lg bg-white/[0.08] text-xs text-white font-semibold flex items-center gap-1.5"
                                    >
                                        <MessageSquare className="w-3.5 h-3.5" /> Chat with Seller
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setOfferOpen(true)}
                                        className="px-4 py-2 rounded-lg bg-emerald-500 text-black text-xs font-bold hover:bg-emerald-400"
                                    >
                                        {listing.listingType === "sell" ? "Make Offer" : "Request Booking"}
                                    </button>
                                </>
                            )}
                            {isSeller && (
                                <select
                                    value={listing.availability}
                                    onChange={(e) => handleStatusChange(e.target.value)}
                                    className="px-3 py-2 bg-zinc-900 border border-white/[0.12] rounded-lg text-xs text-white"
                                >
                                    <option value="active">Active</option>
                                    <option value="paused">Paused</option>
                                    <option value="reserved">Reserved</option>
                                    <option value="sold">Sold</option>
                                    <option value="rented">Rented</option>
                                </select>
                            )}
                        </div>
                    </div>
                </div>

                {/* Verified Reviews Section */}
                <div className="bg-[#111113]/80 border border-white/[0.08] rounded-xl p-5 space-y-4">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        Verified Buyer Reviews ({listing.reviews?.length || 0})
                    </h2>
                    {user && !isSeller && (
                        <form onSubmit={handleSubmitReview} className="p-3.5 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-2">
                            <div className="flex items-center gap-2 text-xs text-zinc-300">
                                <span>Rating:</span>
                                <select
                                    value={reviewRating}
                                    onChange={(e) => setReviewRating(Number(e.target.value))}
                                    className="px-2 py-1 bg-zinc-900 border border-white/[0.1] rounded text-white"
                                >
                                    {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
                                </select>
                            </div>
                            <textarea
                                rows={2}
                                value={reviewComment}
                                onChange={(e) => setReviewComment(e.target.value)}
                                placeholder="Write a verified review (requires prior marketplace chat)..."
                                className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <div className="flex justify-end">
                                <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-white text-black text-xs font-semibold">
                                    Post Review
                                </button>
                            </div>
                        </form>
                    )}

                    {(!listing.reviews || listing.reviews.length === 0) ? (
                        <p className="text-xs text-zinc-500">No verified seller reviews yet.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {listing.reviews.map((r: any) => (
                                <div key={r._id} className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.07] space-y-1 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-semibold text-white">{r.reviewer?.name || "Buyer"}</span>
                                        <span className="text-amber-300">{r.rating} ★</span>
                                    </div>
                                    {r.comment && <p className="text-zinc-300">{r.comment}</p>}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {offerOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
                        <form onSubmit={handleSubmitOffer} className="w-full max-w-md bg-[#111113] border border-white/[0.12] rounded-2xl p-5 space-y-3">
                            <h3 className="text-sm font-bold text-white">
                                {listing.listingType === "sell" ? "Make Offer in Chat" : "Send Booking Request"}
                            </h3>
                            <input
                                required
                                type="number"
                                min="0"
                                value={offerAmount}
                                onChange={(e) => setOfferAmount(e.target.value)}
                                placeholder={`Offer amount (${listing.pricing?.currency})`}
                                className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            {listing.listingType !== "sell" && (
                                <input
                                    value={bookingDates}
                                    onChange={(e) => setBookingDates(e.target.value)}
                                    placeholder="Preferred dates / schedule (e.g. Jan 10 - Jan 15)"
                                    className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                                />
                            )}
                            <textarea
                                rows={2}
                                value={offerNote}
                                onChange={(e) => setOfferNote(e.target.value)}
                                placeholder="Optional message to seller..."
                                className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.1] rounded-lg text-xs text-white"
                            />
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setOfferOpen(false)} className="px-3 py-1.5 text-xs text-zinc-400">Cancel</button>
                                <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-500 text-black text-xs font-bold">Send in Chat</button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </ModuleGuard>
    );
}
