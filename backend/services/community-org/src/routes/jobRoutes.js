const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth, contextAuth } = require("@zuvo/shared");
const jobController = require("../controllers/jobController");

const { resolveOrgContext } = contextAuth;

router.get("/applications/mine", authenticate, jobController.getMyApplications);
router.patch("/applications/:applicationId", authenticate, resolveOrgContext(["job:review"]), jobController.updateApplicationStatus);

router.route("/")
    .get(optionalAuth, jobController.listJobs)
    .post(authenticate, resolveOrgContext(["job:manage"]), jobController.createJob);

router.patch("/:id/status", authenticate, resolveOrgContext(["job:manage"]), jobController.updateJobStatus);
router.post("/:id/apply", authenticate, jobController.applyToJob);
router.get("/:id/applications", authenticate, resolveOrgContext(["job:review"]), jobController.getJobApplications);

module.exports = router;
