const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth } = require("@zuvo/shared");
const streamController = require("../controllers/streamController");

router.route("/")
    .get(optionalAuth, streamController.listStreams)
    .post(authenticate, streamController.createStream);

router.get("/:id", optionalAuth, streamController.getStream);
router.post("/:id/cohost/request", authenticate, streamController.requestCohost);
router.post("/:id/cohost/approve", authenticate, streamController.approveCohost);
router.post("/:id/end", authenticate, streamController.endStream);

module.exports = router;
