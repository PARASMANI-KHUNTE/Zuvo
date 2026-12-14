const express = require("express");
const router = express.Router();
const { authenticate } = require("@zuvo/shared");
const callController = require("../controllers/callController");

router.post("/initiate", authenticate, callController.initiateCall);
router.post("/:id/accept", authenticate, callController.acceptCall);
router.post("/:id/end", authenticate, callController.endCall);

module.exports = router;
