const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { models, audit } = require("@zuvo/shared");
const marketplaceCtrl = require("../services/marketplace/src/controllers/marketplaceController");
const { createEscrowIntent } = require("../services/marketplace/src/adapters/paymentAdapter");

const oid = () => new mongoose.Types.ObjectId().toString();

function invoke(fn, req) {
    let resolveDone;
    const done = new Promise((res) => { resolveDone = res; });
    const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; resolveDone({ statusCode: this.statusCode, body: payload }); return this; },
    };
    fn({ ip: "127.0.0.1", headers: {}, params: {}, query: {}, body: {}, ...req }, res, (err) => {
        if (err) res.status(500).json({ success: false, message: err.message });
    });
    return done;
}

test("Phase 5 (#145): Listing schema configures 2dsphere index, validates coords & pricing", () => {
    const Listing = models.Listing();
    const indexes = Listing.schema.indexes();
    const geoIdx = indexes.find(([fields]) => fields.location === "2dsphere");
    assert.ok(geoIdx, "Listing must configure a 2dsphere index on location");

    const invalidCoords = new Listing({
        listingType: "sell",
        sellerId: oid(),
        title: "Road Bike",
        description: "Carbon frame bike",
        category: "sports",
        pricing: { amount: 450, currency: "USD" },
        location: { type: "Point", coordinates: [210, 95] },
    });
    assert.ok(invalidCoords.validateSync()?.errors?.["location.coordinates"]);

    const negPrice = new Listing({
        listingType: "sell",
        sellerId: oid(),
        title: "Road Bike",
        description: "Carbon frame bike",
        category: "sports",
        pricing: { amount: -10, currency: "USD" },
        location: { type: "Point", coordinates: [77.6, 12.9] },
    });
    assert.ok(negPrice.validateSync()?.errors?.["pricing.amount"]);
});

test("Phase 5 (#145): listListings applies $geoWithin $centerSphere filter and computes distanceKm", async () => {
    const Listing = models.Listing();
    const User = models.User();
    const Organization = models.Organization();

    const origFind = Listing.find;
    const origUserFind = User.find;
    const origOrgFind = Organization.find;

    let capturedFilter = null;
    try {
        Listing.find = (filter) => {
            capturedFilter = filter;
            return {
                sort: () => ({
                    limit: () => ({
                        lean: async () => ([{
                            _id: oid(),
                            listingType: "rent",
                            sellerId: oid(),
                            title: "2BHK near Koramangala",
                            pricing: { amount: 24000, currency: "INR" },
                            location: { type: "Point", coordinates: [77.6245, 12.9352], city: "Bengaluru" },
                        }]),
                    }),
                }),
            };
        };
        User.find = () => ({ select: () => ({ lean: async () => [] }) });
        Organization.find = () => ({ select: () => ({ lean: async () => [] }) });

        const res = await invoke(marketplaceCtrl.listListings, {
            query: { listingType: "rent", lat: "12.9352", lng: "77.6245", radiusKm: "10", maxPrice: "25000" },
        });
        assert.equal(res.statusCode, 200);
        assert.ok(capturedFilter.location.$geoWithin.$centerSphere);
        assert.equal(capturedFilter["pricing.amount"].$lte, 25000);
        assert.equal(res.body.data[0].distanceKm, 0);
    } finally {
        Listing.find = origFind;
        User.find = origUserFind;
        Organization.find = origOrgFind;
    }
});

test("Phase 5 (#147/#122): respondToOffer prevents buyer self-acceptance (403) and seller acceptance marks listing sold/rented", async () => {
    const Message = models.Message();
    const Listing = models.Listing();
    const OrganizationMember = models.OrganizationMember();

    const origMsgFind = Message.findById;
    const origLstFind = Listing.findById;
    const origOrgExists = OrganizationMember.exists;
    const origAudit = audit.logAudit;

    const buyerId = oid();
    const sellerId = oid();
    const listingId = oid();

    try {
        audit.logAudit = async () => {};
        const mockMessage = {
            _id: oid(),
            sender: buyerId,
            messageType: "offer",
            metadata: { listingId, amount: 400, currency: "USD", offerStatus: "pending" },
            async save() { return this; },
        };
        const mockListing = {
            _id: listingId,
            listingType: "sell",
            sellerId,
            availability: "active",
            async save() { return this; },
        };

        Message.findById = async () => mockMessage;
        Listing.findById = async () => mockListing;
        OrganizationMember.exists = async () => null;

        // 1. Buyer tries to self-accept their own offer -> 403
        const buyerRes = await invoke(marketplaceCtrl.respondToOffer, {
            user: { _id: buyerId },
            params: { messageId: mockMessage._id },
            body: { action: "accepted" },
        });
        assert.equal(buyerRes.statusCode, 403);

        // 2. Seller accepts offer -> transitions listing to 'sold' & returns v1 escrow hook
        const sellerRes = await invoke(marketplaceCtrl.respondToOffer, {
            user: { _id: sellerId },
            params: { messageId: mockMessage._id },
            body: { action: "accepted" },
        });
        assert.equal(sellerRes.statusCode, 200);
        assert.equal(mockMessage.metadata.offerStatus, "accepted");
        assert.equal(mockListing.availability, "sold");
        assert.equal(sellerRes.body.data.escrow.provider, "none_v1_cash_meet");

        const stripeHook = await createEscrowIntent(
            { listingId, buyerId, sellerId, amount: 400, currency: "USD" },
            { ESCROW_PROVIDER: "stripe_connect", STRIPE_SECRET_KEY: "sk_test_placeholder" }
        );
        assert.equal(stripeHook.provider, "stripe_connect");
    } finally {
        Message.findById = origMsgFind;
        Listing.findById = origLstFind;
        OrganizationMember.exists = origOrgExists;
        audit.logAudit = origAudit;
    }
});

test("Phase 5 (#147): createSellerReview rejects unverified reviewers without marketplace chat (403)", async () => {
    const Listing = models.Listing();
    const Conversation = models.Conversation();
    const SellerReview = models.SellerReview();

    const origLstFind = Listing.findById;
    const origConvFind = Conversation.findOne;
    const origRevUpsert = SellerReview.findOneAndUpdate;

    const reviewerId = oid();
    const sellerId = oid();
    const listingId = oid();

    try {
        Listing.findById = () => ({ lean: async () => ({ _id: listingId, sellerId }) });
        Conversation.findOne = () => ({ select: () => ({ lean: async () => null }) });

        const unverifiedRes = await invoke(marketplaceCtrl.createSellerReview, {
            user: { _id: reviewerId },
            params: { id: listingId },
            body: { rating: 5, comment: "Great seller!" },
        });
        assert.equal(unverifiedRes.statusCode, 403);

        Conversation.findOne = () => ({ select: () => ({ lean: async () => ({ _id: oid() }) }) });
        SellerReview.findOneAndUpdate = async (_q, update) => ({ _id: oid(), ...update });

        const verifiedRes = await invoke(marketplaceCtrl.createSellerReview, {
            user: { _id: reviewerId },
            params: { id: listingId },
            body: { rating: 5, comment: "Smooth meetup and accurate item!" },
        });
        assert.equal(verifiedRes.statusCode, 201);
        assert.equal(verifiedRes.body.data.rating, 5);
    } finally {
        Listing.findById = origLstFind;
        Conversation.findOne = origConvFind;
        SellerReview.findOneAndUpdate = origRevUpsert;
    }
});
