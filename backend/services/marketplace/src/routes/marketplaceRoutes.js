const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth, contextAuth } = require("@zuvo/shared");
const marketplaceController = require("../controllers/marketplaceController");

const { resolveOrgContext } = contextAuth;

router.route("/")
    .get(optionalAuth, marketplaceController.listListings)
    .post(authenticate, resolveOrgContext(["marketplace:manage"], { optional: true }), marketplaceController.createListing);

router.patch("/offers/:messageId", authenticate, marketplaceController.respondToOffer);

router.get("/:slugOrId", optionalAuth, marketplaceController.getListing);
router.patch("/:id", authenticate, resolveOrgContext(["marketplace:manage"], { optional: true }), marketplaceController.updateListing);
router.post("/:id/save", authenticate, marketplaceController.toggleSaveListing);
router.post("/:id/chat", authenticate, marketplaceController.startListingChat);
router.post("/:id/offers", authenticate, marketplaceController.createOfferOrBooking);
router.post("/:id/reviews", authenticate, marketplaceController.createSellerReview);

module.exports = router;
