const { asyncHandler, models, audit, escapeRegex } = require("@zuvo/shared");

const JobPosting = models.JobPosting();
const JobApplication = models.JobApplication();
const Organization = models.Organization();
const User = models.User();

// @route GET /api/v1/jobs
exports.listJobs = asyncHandler(async (req, res) => {
    const filter = { isDeleted: { $ne: true } };
    if (req.query.status) {
        filter.status = String(req.query.status);
    } else {
        filter.status = "open";
    }
    if (req.query.orgId && /^[0-9a-fA-F]{24}$/.test(String(req.query.orgId))) {
        filter.orgId = String(req.query.orgId);
    }
    if (["remote", "hybrid", "onsite"].includes(String(req.query.workplaceType || ""))) {
        filter.workplaceType = String(req.query.workplaceType);
    }
    if (["full-time", "part-time", "contract", "internship", "freelance"].includes(String(req.query.employmentType || ""))) {
        filter.employmentType = String(req.query.employmentType);
    }
    const q = String(req.query.q || "").trim().slice(0, 80);
    if (q) {
        const safeQ = escapeRegex(q);
        filter.$or = [
            { title: { $regex: safeQ, $options: "i" } },
            { description: { $regex: safeQ, $options: "i" } },
            { skillsRequired: { $regex: safeQ, $options: "i" } },
        ];
    }

    const jobs = await JobPosting.find(filter).sort({ createdAt: -1 }).limit(40).lean();
    const orgIds = [...new Set(jobs.map((j) => j.orgId?.toString()).filter(Boolean))];
    const orgs = orgIds.length
        ? await Organization.find({ _id: { $in: orgIds } }).select("name slug logo verified location").lean()
        : [];
    const orgMap = new Map(orgs.map((o) => [o._id.toString(), o]));

    const actorId = (req.user?._id || req.user?.id || "").toString();
    let appliedSet = new Set();
    if (actorId && jobs.length > 0) {
        const myApps = await JobApplication.find({
            applicantId: actorId,
            jobId: { $in: jobs.map((j) => j._id) },
        })
            .select("jobId")
            .lean();
        appliedSet = new Set(myApps.map((a) => a.jobId.toString()));
    }

    const data = jobs.map((j) => ({
        ...j,
        organization: orgMap.get(j.orgId?.toString()) || null,
        hasApplied: appliedSet.has(j._id.toString()),
    }));

    res.status(200).json({ success: true, data });
});

// @route POST /api/v1/jobs (requires X-Act-As-Org + job:manage)
exports.createJob = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const {
        title,
        description,
        workplaceType = "remote",
        employmentType = "full-time",
        location = "Remote",
        salaryRange,
        skillsRequired,
    } = req.body || {};

    if (!title || !description) {
        return res.status(400).json({ success: false, message: "Job title and description are required" });
    }

    const job = await JobPosting.create({
        orgId: req.orgContext.orgId,
        postedBy: actorId,
        title: String(title).trim(),
        description: String(description).trim(),
        workplaceType: ["remote", "hybrid", "onsite"].includes(workplaceType) ? workplaceType : "remote",
        employmentType: ["full-time", "part-time", "contract", "internship", "freelance"].includes(employmentType)
            ? employmentType
            : "full-time",
        location: String(location || "Remote").trim(),
        salaryRange: salaryRange && typeof salaryRange === "object"
            ? {
                min: salaryRange.min !== undefined && salaryRange.min !== null ? Number(salaryRange.min) : null,
                max: salaryRange.max !== undefined && salaryRange.max !== null ? Number(salaryRange.max) : null,
                currency: String(salaryRange.currency || "USD").slice(0, 8),
            }
            : undefined,
        skillsRequired: Array.isArray(skillsRequired)
            ? skillsRequired.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
            : [],
        status: "open",
    });

    await audit.logAudit({
        userId: actorId,
        action: "JOB_CREATE",
        resource: "JobPosting",
        resourceId: job._id,
        newData: { orgId: req.orgContext.orgId, title: job.title },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(201).json({ success: true, data: job });
});

// @route PATCH /api/v1/jobs/:id/status (requires X-Act-As-Org + job:manage)
exports.updateJobStatus = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { status } = req.body || {};
    if (!["open", "paused", "closed"].includes(status)) {
        return res.status(400).json({ success: false, message: "status must be open, paused, or closed" });
    }

    const job = await JobPosting.findOneAndUpdate(
        { _id: req.params.id, orgId: req.orgContext.orgId, isDeleted: { $ne: true } },
        { status },
        { new: true }
    );
    if (!job) {
        return res.status(404).json({ success: false, message: "Job posting not found for this organization" });
    }

    await audit.logAudit({
        userId: actorId,
        action: "JOB_STATUS_UPDATE",
        resource: "JobPosting",
        resourceId: job._id,
        newData: { status },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, data: job });
});

// @route POST /api/v1/jobs/:id/apply
exports.applyToJob = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const job = await JobPosting.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).lean();
    if (!job || job.status !== "open") {
        return res.status(404).json({ success: false, message: "Open job posting not found" });
    }

    const existing = await JobApplication.findOne({ jobId: job._id, applicantId: actorId }).lean();
    if (existing) {
        return res.status(409).json({ success: false, message: "You have already applied to this job" });
    }

    const applicant = await User.findById(actorId).select("professionalProfile").lean();
    const resumeUrl = String(req.body?.resumeUrl || applicant?.professionalProfile?.resumeUrl || "").trim();
    const headline = String(req.body?.headline || applicant?.professionalProfile?.headline || "").trim();
    const coverNote = String(req.body?.coverNote || "").trim();

    const application = await JobApplication.create({
        jobId: job._id,
        orgId: job.orgId,
        applicantId: actorId,
        resumeUrl,
        headline,
        coverNote,
        status: "submitted",
    });

    await JobPosting.findByIdAndUpdate(job._id, { $inc: { applicationsCount: 1 } }).catch(() => null);

    res.status(201).json({ success: true, data: application });
});

// @route GET /api/v1/jobs/applications/mine
exports.getMyApplications = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const apps = await JobApplication.find({ applicantId: actorId }).sort({ createdAt: -1 }).lean();
    const jobIds = [...new Set(apps.map((a) => a.jobId.toString()))];
    const jobs = jobIds.length ? await JobPosting.find({ _id: { $in: jobIds } }).select("title workplaceType location status orgId").lean() : [];
    const jobMap = new Map(jobs.map((j) => [j._id.toString(), j]));

    res.status(200).json({
        success: true,
        data: apps.map((a) => ({ ...a, job: jobMap.get(a.jobId.toString()) || null })),
    });
});

// @route GET /api/v1/jobs/:id/applications (requires X-Act-As-Org + job:review)
exports.getJobApplications = asyncHandler(async (req, res) => {
    const job = await JobPosting.findOne({ _id: req.params.id, orgId: req.orgContext.orgId }).lean();
    if (!job) {
        return res.status(404).json({ success: false, message: "Job posting not found for this organization" });
    }

    const apps = await JobApplication.find({ jobId: job._id }).sort({ createdAt: -1 }).lean();
    const userIds = apps.map((a) => a.applicantId);
    const users = userIds.length
        ? await User.find({ _id: { $in: userIds } }).select("name username avatar professionalProfile").lean()
        : [];
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    const enriched = apps.map((a) => ({
        ...a,
        applicant: userMap.get(a.applicantId.toString()) || null,
    }));

    res.status(200).json({ success: true, data: enriched });
});

// @route PATCH /api/v1/jobs/applications/:applicationId (requires X-Act-As-Org + job:review)
exports.updateApplicationStatus = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { status } = req.body || {};
    if (!["submitted", "reviewing", "shortlisted", "rejected", "hired"].includes(status)) {
        return res.status(400).json({ success: false, message: "Invalid application status" });
    }

    const app = await JobApplication.findOneAndUpdate(
        { _id: req.params.applicationId, orgId: req.orgContext.orgId },
        { status },
        { new: true }
    );
    if (!app) {
        return res.status(404).json({ success: false, message: "Application not found for this organization" });
    }

    await audit.logAudit({
        userId: actorId,
        action: "JOB_APPLICATION_REVIEW",
        resource: "JobApplication",
        resourceId: app._id,
        newData: { status },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, data: app });
});
