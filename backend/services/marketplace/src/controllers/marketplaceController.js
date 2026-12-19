const { asyncHandler, models, audit, MessageBus, internalServices, redisClient, contextAuth, escapeRegex } = require("@zuvo/shared");
const { createEscrowIntent } = require("../adapters/paymentAdapter");

const Listing = models.Listing();
const SellerReview = models.SellerReview();
const Conversation = models.Conversation();
const Message = models.Message();
const Relationship = models.Relationship();
const Organization = models.Organization();
const OrganizationMember = models.OrganizationMember();
const User = models.User();

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function isBlockedBetween(userA, userB) {
    if (!userA || !userB || String(userA) === String(userB)) return false;
    const hit = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: userA, following: userB },
            { follower: userB, following: userA },
        ],
    });
    return Boolean(hit);
}

// @route GET /api/v1/marketplace
exports.listListings = asyncHandler(async (req, res) => {
    const filter = {
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" },
        availability: String(req.query.availability || "active"),
    };

    if (["sell", "rent", "service"].includes(String(req.query.listingType || ""))) {
        filter.listingType = String(req.query.listingType);
    }
    if (req.query.category) {
        filter.category = String(req.query.category).trim().toLowerCase();
    }
    if (req.query.city) {
        const safeCity = escapeRegex(String(req.query.city).trim().slice(0, 80));
        filter["location.city"] = { $regex: safeCity, $options: "i" };
    }
    if (req.query.sellerId && OBJECT_ID_RE.test(String(req.query.sellerId))) {
        filter.sellerId = String(req.query.sellerId);
    }

    const minPrice = req.query.minPrice !== undefined ? Number(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : null;
    if ((minPrice !== null && !Number.isNaN(minPrice)) || (maxPrice !== null && !Number.isNaN(maxPrice))) {
        filter["pricing.amount"] = {};
        if (minPrice !== null && !Number.isNaN(minPrice)) filter["pricing.amount"].$gte = Math.max(0, minPrice);
        if (maxPrice !== null && !Number.isNaN(maxPrice)) filter["pricing.amount"].$lte = Math.max(0, maxPrice);
    }

    const lat = req.query.lat !== undefined ? Number(req.query.lat) : null;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : null;
    const radiusKm = Math.min(200, Math.max(1, Number(req.query.radiusKm) || 25));

    if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
        if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            return res.status(400).json({ success: false, message: "lat must be in [-90, 90] and lng must be in [-180, 180]" });
        }
        filter.location = {
            $geoWithin: {
                $centerSphere: [[lng, lat], radiusKm / 6378.1],
            },
        };
    }

    const q = String(req.query.q || "").trim().slice(0, 80);
    let semanticIds = [];
    if (q) {
        const semHits = await internalServices
            .callAiMl(
                "/internal/ai/listings/search",
                {
                    query: q,
                    limit: 30,
                    category: filter.category || null,
                    listingType: filter.listingType || null,
                    city: req.query.city || null,
                    priceMax: maxPrice,
                },
                []
            )
            .catch(() => []);
        semanticIds = Array.isArray(semHits) ? semHits.map((h) => h.id).filter(Boolean) : [];
        const safeQ = escapeRegex(q);
        const orClauses = [
            { title: { $regex: safeQ, $options: "i" } },
            { description: { $regex: safeQ, $options: "i" } },
            { category: { $regex: safeQ, $options: "i" } },
        ];
        if (semanticIds.length > 0) {
            const validSemantic = semanticIds.filter((id) => OBJECT_ID_RE.test(String(id)));
            if (validSemantic.length > 0) orClauses.push({ _id: { $in: validSemantic } });
        }
        filter.$or = orClauses;
    }

    const sortKey = String(req.query.sort || "newest");
    const sortSpec =
        sortKey === "price_asc"
            ? { "pricing.amount": 1 }
            : sortKey === "price_desc"
              ? { "pricing.amount": -1 }
              : { createdAt: -1 };

    const listings = await Listing.find(filter).sort(sortSpec).limit(50).lean();

    const sellerIds = [...new Set(listings.map((l) => l.sellerId?.toString()).filter(Boolean))];
    const orgIds = [...new Set(listings.map((l) => l.organizationId?.toString()).filter(Boolean))];
    const [sellers, orgs] = await Promise.all([
        sellerIds.length ? User.find({ _id: { $in: sellerIds } }).select("name username avatar isVerified").lean() : [],
        orgIds.length ? Organization.find({ _id: { $in: orgIds } }).select("name slug logo verified").lean() : [],
    ]);
    const sellerMap = new Map(sellers.map((s) => [s._id.toString(), s]));
    const orgMap = new Map(orgs.map((o) => [o._id.toString(), o]));

    let enriched = listings.map((l) => {
        const coords = l.location?.coordinates;
        const distanceKm =
            lat !== null && lng !== null && Array.isArray(coords) && coords.length === 2
                ? Math.round(haversineKm(lat, lng, coords[1], coords[0]) * 10) / 10
                : null;
        return {
            ...l,
            seller: sellerMap.get(l.sellerId?.toString()) || null,
            organization: l.organizationId ? orgMap.get(l.organizationId.toString()) || null : null,
            distanceKm,
        };
    });

    if (sortKey === "nearest" && lat !== null && lng !== null) {
        enriched.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
    }

    res.status(200).json({ success: true, data: enriched });
});

// @route POST /api/v1/marketplace
exports.createListing = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const {
        listingType = "sell",
        title,
        description,
        category = "general",
        attributes = {},
        pricing = {},
        media = [],
        location = {},
    } = req.body || {};

    if (!["sell", "rent", "service"].includes(listingType)) {
        return res.status(400).json({ success: false, message: "listingType must be sell, rent, or service" });
    }
    if (!title || String(title).trim().length < 3 || !description || String(description).trim().length < 5) {
        return res.status(400).json({ success: false, message: "Listing title (>=3 chars) and description (>=5 chars) are required" });
    }
    const amount = Number(pricing.amount);
    if (Number.isNaN(amount) || amount < 0) {
        return res.status(400).json({ success: false, message: "Valid non-negative pricing.amount is required" });
    }

    const rawCoords = Array.isArray(location.coordinates) ? location.coordinates : [0, 0];
    const lng = Number(rawCoords[0]);
    const lat = Number(rawCoords[1]);
    if (Number.isNaN(lng) || Number.isNaN(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
        return res.status(400).json({ success: false, message: "Valid location coordinates [lng, lat] required" });
    }

    const listing = await Listing.create({
        listingType,
        sellerId: actorId,
        sellerType: req.orgContext ? "organization" : "user",
        organizationId: req.orgContext?.orgId || null,
        title: String(title).trim(),
        description: String(description).trim(),
        category: String(category).trim().toLowerCase(),
        attributes: attributes && typeof attributes === "object" ? attributes : {},
        pricing: {
            amount,
            currency: String(pricing.currency || "USD").toUpperCase().slice(0, 6),
            billingUnit: ["one_time", "hour", "day", "month"].includes(pricing.billingUnit) ? pricing.billingUnit : "one_time",
            negotiable: pricing.negotiable !== false,
            securityDeposit: Math.max(0, Number(pricing.securityDeposit) || 0),
        },
        media: Array.isArray(media)
            ? media.filter((m) => m?.url).map((m) => ({ url: m.url, publicId: m.publicId || "", imageHash: m.imageHash || "" }))
            : [],
        location: {
            type: "Point",
            coordinates: [lng, lat],
            city: String(location.city || "").trim(),
            neighborhood: String(location.neighborhood || "").trim(),
            label: String(location.label || [location.neighborhood, location.city].filter(Boolean).join(", ")).trim(),
        },
    });

    await audit.logAudit({
        userId: actorId,
        action: "LISTING_CREATE",
        resource: "Listing",
        resourceId: listing._id,
        newData: { listingType, title: listing.title, amount },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    await MessageBus.publish("zuvo_tasks", {
        type: "LISTING_INDEX",
        listingId: listing._id.toString(),
    }).catch(() => null);

    res.status(201).json({ success: true, data: listing });
});

// @route GET /api/v1/marketplace/:slugOrId
exports.getListing = asyncHandler(async (req, res) => {
    const ref = String(req.params.slugOrId || "").trim();
    const query = OBJECT_ID_RE.test(ref)
        ? { _id: ref, isDeleted: { $ne: true } }
        : { slug: ref.toLowerCase(), isDeleted: { $ne: true } };

    const listing = await Listing.findOne(query).lean();
    if (!listing || listing.moderationStatus === "flagged_hidden") {
        return res.status(404).json({ success: false, message: "Listing not found" });
    }

    const viewerId = (req.user?._id || req.user?.id || "").toString();
    const [seller, org, reviews, ratingAgg] = await Promise.all([
        User.findById(listing.sellerId).select("name username avatar isVerified createdAt").lean(),
        listing.organizationId ? Organization.findById(listing.organizationId).select("name slug logo verified").lean() : null,
        SellerReview.find({ sellerId: listing.sellerId }).sort({ createdAt: -1 }).limit(20).lean(),
        SellerReview.aggregate([
            { $match: { sellerId: listing.sellerId } },
            { $group: { _id: "$sellerId", avgRating: { $avg: "$rating" }, reviewsCount: { $sum: 1 } } },
        ]).catch(() => []),
    ]);

    const reviewerIds = [...new Set(reviews.map((r) => r.reviewerId.toString()))];
    const reviewers = reviewerIds.length ? await User.find({ _id: { $in: reviewerIds } }).select("name username avatar").lean() : [];
    const revMap = new Map(reviewers.map((u) => [u._id.toString(), u]));

    const aggRow = Array.isArray(ratingAgg) && ratingAgg[0] ? ratingAgg[0] : null;
    const reviewsCount = aggRow ? aggRow.reviewsCount : reviews.length;
    const avgRating = aggRow
        ? Math.round(aggRow.avgRating * 10) / 10
        : reviews.length > 0
          ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10
          : null;

    await Listing.findByIdAndUpdate(listing._id, { $inc: { viewsCount: 1 } }).catch(() => null);

    res.status(200).json({
        success: true,
        data: {
            ...listing,
            seller,
            organization: org,
            isSaved: Boolean(viewerId && (listing.savedBy || []).some((id) => id.toString() === viewerId)),
            sellerStats: { avgRating, reviewsCount },
            reviews: reviews.map((r) => ({ ...r, reviewer: revMap.get(r.reviewerId.toString()) || null })),
        },
    });
});

// @route PATCH /api/v1/marketplace/:id
exports.updateListing = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const listing = await Listing.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!listing) {
        return res.status(404).json({ success: false, message: "Listing not found" });
    }

    const isOwner = listing.sellerId.toString() === actorId;
    const isOrgManager = Boolean(
        listing.organizationId &&
            req.orgContext?.orgId === listing.organizationId.toString()
    );
    if (!isOwner && !isOrgManager && req.user?.role !== "admin") {
        return res.status(403).json({ success: false, message: "Only the listing owner or org manager can edit this listing" });
    }

    const { title, description, availability, pricing, location } = req.body || {};
    if (title !== undefined) listing.title = String(title).trim();
    if (description !== undefined) listing.description = String(description).trim();
    if (["active", "reserved", "sold", "rented", "paused"].includes(availability)) {
        listing.availability = availability;
    }
    if (pricing && typeof pricing === "object" && pricing.amount !== undefined) {
        const amt = Number(pricing.amount);
        if (Number.isNaN(amt) || amt < 0) {
            return res.status(400).json({ success: false, message: "Invalid price amount" });
        }
        listing.pricing.amount = amt;
    }
    if (location && typeof location === "object") {
        if (location.city !== undefined) listing.location.city = String(location.city).trim();
        if (location.neighborhood !== undefined) listing.location.neighborhood = String(location.neighborhood).trim();
    }

    await listing.save();
    await MessageBus.publish("zuvo_tasks", { type: "LISTING_INDEX", listingId: listing._id.toString() }).catch(() => null);

    res.status(200).json({ success: true, data: listing });
});

// @route POST /api/v1/marketplace/:id/save
exports.toggleSaveListing = asyncHandler(async (req, res) => {
    const userId = (req.user._id || req.user.id).toString();
    const listing = await Listing.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!listing) {
        return res.status(404).json({ success: false, message: "Listing not found" });
    }
    const already = listing.savedBy.some((id) => id.toString() === userId);
    if (already) {
        listing.savedBy = listing.savedBy.filter((id) => id.toString() !== userId);
    } else {
        listing.savedBy.push(userId);
    }
    listing.savesCount = listing.savedBy.length;
    await listing.save();

    res.status(200).json({ success: true, data: { saved: !already, savesCount: listing.savesCount } });
});

async function ensureListingConversation(listing, buyerId) {
    const sellerId = listing.sellerId.toString();
    let conv = await Conversation.findOne({
        isGroup: false,
        contextType: "marketplace",
        contextRefId: listing._id,
        participants: { $all: [buyerId, sellerId] },
    });
    if (!conv) {
        conv = await Conversation.create({
            participants: [buyerId, sellerId],
            isGroup: false,
            contextType: "marketplace",
            contextRefId: listing._id,
        });
    }
    return conv;
}

// @route POST /api/v1/marketplace/:id/chat
exports.startListingChat = asyncHandler(async (req, res) => {
    const buyerId = (req.user._id || req.user.id).toString();
    const listing = await Listing.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).lean();
    if (!listing) {
        return res.status(404).json({ success: false, message: "Listing not found" });
    }
    if (listing.sellerId.toString() === buyerId) {
        return res.status(400).json({ success: false, message: "Cannot open buyer chat on your own listing" });
    }
    if (await isBlockedBetween(buyerId, listing.sellerId.toString())) {
        return res.status(403).json({ success: false, message: "Chat is blocked between these users" });
    }

    const conv = await ensureListingConversation(listing, buyerId);
    res.status(200).json({ success: true, data: conv });
});

// @route POST /api/v1/marketplace/:id/offers
exports.createOfferOrBooking = asyncHandler(async (req, res) => {
    const buyerId = (req.user._id || req.user.id).toString();
    const { amount, bookingDates = "", note = "" } = req.body || {};

    const listing = await Listing.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).lean();
    if (!listing) {
        return res.status(404).json({ success: false, message: "Listing not found" });
    }
    if (listing.sellerId.toString() === buyerId) {
        return res.status(400).json({ success: false, message: "Cannot submit an offer on your own listing" });
    }
    if (listing.availability !== "active") {
        return res.status(409).json({ success: false, message: `Listing is currently ${listing.availability}` });
    }
    if (await isBlockedBetween(buyerId, listing.sellerId.toString())) {
        return res.status(403).json({ success: false, message: "Interaction blocked between these users" });
    }

    const offerAmount = amount !== undefined && amount !== null ? Number(amount) : listing.pricing.amount;
    if (Number.isNaN(offerAmount) || offerAmount < 0) {
        return res.status(400).json({ success: false, message: "Offer amount must be a valid non-negative number" });
    }

    const conv = await ensureListingConversation(listing, buyerId);
    const msgType = listing.listingType === "sell" ? "offer" : "booking";
    const summaryText =
        msgType === "offer"
            ? `Offer: ${listing.pricing.currency} ${offerAmount} for ${listing.title}${note ? ` — ${String(note).trim()}` : ""}`
            : `Booking request: ${listing.title} (${listing.pricing.currency} ${offerAmount})${bookingDates ? ` · ${String(bookingDates).trim()}` : ""}`;

    const message = await Message.create({
        conversationId: conv._id,
        sender: buyerId,
        messageType: msgType,
        content: summaryText,
        metadata: {
            listingId: listing._id,
            listingTitle: listing.title,
            amount: offerAmount,
            currency: listing.pricing.currency,
            bookingDates: String(bookingDates || "").trim().slice(0, 120),
            offerStatus: "pending",
        },
    });

    await Conversation.findByIdAndUpdate(conv._id, { lastMessage: message._id }).catch(() => null);
    if (redisClient?.isOpen) {
        await redisClient.publish("chat_messages", JSON.stringify(message.toObject ? message.toObject() : message)).catch(() => null);
    }

    res.status(201).json({ success: true, data: { conversation: conv, message } });
});

// @route PATCH /api/v1/marketplace/offers/:messageId
exports.respondToOffer = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { action, counterAmount } = req.body || {};
    if (!["accepted", "declined", "countered"].includes(action)) {
        return res.status(400).json({ success: false, message: "action must be accepted, declined, or countered" });
    }

    const message = await Message.findById(req.params.messageId);
    if (!message || !["offer", "booking"].includes(message.messageType) || !message.metadata?.listingId) {
        return res.status(404).json({ success: false, message: "Offer message not found" });
    }

    const listing = await Listing.findById(message.metadata.listingId);
    if (!listing) {
        return res.status(404).json({ success: false, message: "Associated listing not found" });
    }

    const isSeller = listing.sellerId.toString() === actorId;
    const isSender = message.sender.toString() === actorId;
    let isOrgManager = false;
    if (listing.organizationId) {
        const orgMember = await OrganizationMember.findOne({
            orgId: listing.organizationId,
            userId: actorId,
            status: "ACTIVE",
        })
            .select("role permissions")
            .lean();
        isOrgManager = Boolean(
            orgMember && contextAuth.hasOrgPermission(orgMember.role, orgMember.permissions, ["marketplace:manage"])
        );
    }

    if (action === "accepted" || action === "countered") {
        // Strictly prevent buyer from self-accepting or self-countering their own offer (#147, #122)
        if ((!isSeller && !isOrgManager) || isSender) {
            return res.status(403).json({
                success: false,
                message: "Only the listing seller can accept or counter this offer",
            });
        }
    } else if (action === "declined") {
        if (!isSeller && !isOrgManager && !isSender) {
            return res.status(403).json({ success: false, message: "Not authorized to update this offer" });
        }
    }

    if (action === "countered") {
        const nextAmt = Number(counterAmount);
        if (Number.isNaN(nextAmt) || nextAmt < 0) {
            return res.status(400).json({ success: false, message: "Valid counterAmount is required" });
        }
        message.metadata.amount = nextAmt;
    }

    if (message.metadata?.offerStatus && message.metadata.offerStatus !== "pending" && action !== "declined") {
        return res.status(409).json({
            success: false,
            message: `Offer has already been ${message.metadata.offerStatus}`,
        });
    }

    if (action === "accepted" && listing.availability && listing.availability !== "active") {
        return res.status(409).json({
            success: false,
            message: "Listing is no longer available",
        });
    }

    message.metadata.offerStatus = action;
    message.metadata.respondedBy = actorId;
    await message.save();

    let escrow = null;
    if (action === "accepted") {
        listing.availability = listing.listingType === "sell" ? "sold" : listing.listingType === "rent" ? "rented" : "reserved";
        await listing.save();
        escrow = await createEscrowIntent({
            listingId: listing._id.toString(),
            buyerId: message.sender.toString(),
            sellerId: listing.sellerId.toString(),
            amount: message.metadata.amount,
            currency: message.metadata.currency,
        });
    }

    await audit.logAudit({
        userId: actorId,
        action: `LISTING_OFFER_${action.toUpperCase()}`,
        resource: "Message",
        resourceId: message._id,
        newData: { listingId: listing._id, offerStatus: action, listingAvailability: listing.availability },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    if (redisClient?.isOpen) {
        await redisClient.publish("chat_messages", JSON.stringify(message.toObject ? message.toObject() : message)).catch(() => null);
    }

    res.status(200).json({ success: true, data: { message, listing, escrow } });
});

// @route POST /api/v1/marketplace/:id/reviews
exports.createSellerReview = asyncHandler(async (req, res) => {
    const reviewerId = (req.user._id || req.user.id).toString();
    const { rating, comment = "" } = req.body || {};

    const numRating = Number(rating);
    if (Number.isNaN(numRating) || numRating < 1 || numRating > 5) {
        return res.status(400).json({ success: false, message: "rating must be between 1 and 5" });
    }

    const listing = await Listing.findById(req.params.id).lean();
    if (!listing) {
        return res.status(404).json({ success: false, message: "Listing not found" });
    }
    if (listing.sellerId.toString() === reviewerId) {
        return res.status(400).json({ success: false, message: "Sellers cannot review their own listing" });
    }

    // Verified review rule (#147): reviewer MUST have an existing marketplace chat for this listing
    const chat = await Conversation.findOne({
        contextType: "marketplace",
        contextRefId: listing._id,
        participants: { $all: [reviewerId, listing.sellerId] },
    }).select("_id").lean();

    if (!chat) {
        return res.status(403).json({
            success: false,
            message: "Verified chat interaction about this listing is required before leaving a review",
        });
    }

    const review = await SellerReview.findOneAndUpdate(
        { listingId: listing._id, reviewerId },
        {
            sellerId: listing.sellerId,
            conversationId: chat._id,
            rating: Math.round(numRating),
            comment: String(comment || "").trim().slice(0, 1000),
        },
        { upsert: true, new: true, runValidators: true }
    );

    res.status(201).json({ success: true, data: review });
});
