const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth, contextAuth } = require("@zuvo/shared");
const orgController = require("../controllers/orgController");

const { resolveOrgContext } = contextAuth;

router.get("/mine", authenticate, orgController.getMyOrgs);
router.route("/")
    .get(optionalAuth, orgController.listOrgs)
    .post(authenticate, orgController.createOrg);

router.get("/:slugOrId", optionalAuth, orgController.getOrg);
router.patch("/:orgId", authenticate, resolveOrgContext(["org:manage"]), orgController.updateOrg);

router.get("/:orgId/members", authenticate, resolveOrgContext([]), orgController.getOrgMembers);
router.post("/:orgId/members", authenticate, resolveOrgContext(["org:roles"]), orgController.addOrgMember);
router.patch("/:orgId/members/:userId", authenticate, resolveOrgContext(["org:roles"]), orgController.updateOrgMemberRole);
router.delete("/:orgId/members/:userId", authenticate, resolveOrgContext(["org:roles"]), orgController.removeOrgMember);

module.exports = router;
