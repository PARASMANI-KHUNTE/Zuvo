const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth } = require("@zuvo/shared");
const callController = require("../controllers/callController");

router.route("/")
    .get(optionalAuth, callController.listSpaces)
    .post(authenticate, callController.createSpace);

router.post("/:id/join", authenticate, callController.joinSpace);
router.post("/:id/hand", authenticate, callController.toggleRaiseHand);
router.patch("/:id/speakers/:userId", authenticate, callController.updateSpaceSpeaker);
router.post("/:id/end", authenticate, callController.endSpace);

module.exports = router;
