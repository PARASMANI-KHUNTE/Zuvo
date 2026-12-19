const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth, contextAuth } = require("@zuvo/shared");
const streamController = require("../controllers/streamController");

router.route("/")
    .get(optionalAuth, streamController.listStreams)
    .post(
        authenticate,
        contextAuth.resolveOrgContext(["post:publish"], { optional: true }),
        contextAuth.resolveCommunityContext([], { optional: true, fromBody: true }),
        streamController.createStream
    );

router.get("/:id", optionalAuth, streamController.getStream);
router.post("/:id/cohost/request", authenticate, streamController.requestCohost);
router.post("/:id/cohost/approve", authenticate, streamController.approveCohost);
router.post("/:id/end", authenticate, streamController.endStream);

module.exports = router;
