const EXPLORE_CATEGORIES = [
    { id: "all", label: "For You" },
    { id: "design", label: "Design & UI" },
    { id: "photography", label: "Photography" },
    { id: "architecture", label: "Systems & Arch" },
    { id: "ai", label: "AI & Agents" },
    { id: "art", label: "3D & Creative" },
    { id: "shorts", label: "Video Reels" },
    { id: "marketplace", label: "Shop & Finds" },
];

const CATEGORY_TAG_MAP = {
    design: ["design", "ui", "ux", "frontend", "minimalism", "typography", "tokens", "figma"],
    photography: ["photography", "street", "minimal", "portrait", "cinema", "film", "travel"],
    architecture: ["architecture", "microservices", "backend", "redis", "cloud", "kubernetes", "devops", "docker"],
    ai: ["ai", "machinelearning", "llm", "agents", "qdrant", "neural", "computervision", "benchmark"],
    art: ["webgpu", "creativecoding", "shaders", "3d", "webaudio", "art", "spatial"],
};

const MASONRY_RHYTHM = ["tall", "square", "portrait", "wide", "portrait", "tall", "square", "portrait"];

function inferAspectRatio(mediaType, index = 0) {
    if (mediaType === "video") return "tall";
    return MASONRY_RHYTHM[index % MASONRY_RHYTHM.length];
}

function getPrimaryMedia(post) {
    if (Array.isArray(post?.media) && post.media.length > 0 && post.media[0]?.url) {
        return {
            url: post.media[0].url,
            type: post.media[0].type === "video" ? "video" : "image",
        };
    }
    if (post?.image) {
        return { url: post.image, type: "image" };
    }
    return null;
}

function matchesExploreCategory(pin, category) {
    const cat = String(category || "all").toLowerCase().trim();
    if (!cat || cat === "all") return true;
    if (cat === "shorts") return pin.mediaType === "video";
    if (cat === "marketplace") return pin.targetType === "listing";

    const mapped = CATEGORY_TAG_MAP[cat] || [cat];
    const tags = Array.isArray(pin.tags) ? pin.tags.map((t) => String(t).toLowerCase()) : [];
    const haystack = `${pin.title || ""} ${pin.content || ""} ${pin.category || ""}`.toLowerCase();
    return mapped.some((kw) => tags.includes(kw) || haystack.includes(kw));
}

function computeDiscoveryScore(item, nowMs = Date.now()) {
    const likes = Number(item.likesCount || item.savesCount || 0);
    const comments = Number(item.commentsCount || 0);
    const reposts = Number(item.repostsCount || 0);
    const ageHours = Math.max(0, (nowMs - new Date(item.createdAt || nowMs).getTime()) / (1000 * 60 * 60));
    const freshness = Math.max(0, 72 - ageHours) * 0.25;
    const visualBonus = item.mediaType === "video" ? 4 : 2;
    return likes * 3 + comments * 2 + reposts * 2 + freshness + visualBonus;
}

function normalizeExplorePins(posts = [], listings = [], options = {}) {
    const category = String(options.category || "all").toLowerCase().trim();
    const page = Math.max(1, Number.parseInt(options.page, 10) || 1);
    const limit = Math.min(48, Math.max(1, Number.parseInt(options.limit, 10) || 24));
    const nowMs = options.nowMs || Date.now();

    const postPins = [];
    for (let i = 0; i < posts.length; i++) {
        const p = posts[i];
        if (!p || p.isDeleted || p.moderationStatus === "flagged_hidden") continue;
        const media = getPrimaryMedia(p);
        if (!media) continue;

        postPins.push({
            _id: p._id?.toString ? p._id.toString() : String(p._id),
            id: p._id?.toString ? p._id.toString() : String(p._id),
            kind: media.type === "video" ? "reel" : "pin",
            targetType: "post",
            targetId: p._id?.toString ? p._id.toString() : String(p._id),
            slug: p.slug || "",
            title: p.title || "",
            content: p.content || "",
            mediaUrl: media.url,
            mediaType: media.type,
            aspectRatio: inferAspectRatio(media.type, i),
            tags: Array.isArray(p.tags) ? p.tags : [],
            author: p.author || null,
            likesCount: Number(p.likesCount || 0),
            commentsCount: Number(p.commentsCount || 0),
            isLiked: Boolean(p.isLiked),
            isSaved: Boolean(p.isSaved),
            createdAt: p.createdAt,
            score: computeDiscoveryScore({ ...p, mediaType: media.type }, nowMs),
        });
    }

    const listingPins = [];
    for (let i = 0; i < listings.length; i++) {
        const l = listings[i];
        if (!l || l.isDeleted || l.availability !== "active" || l.moderationStatus === "flagged_hidden") continue;
        const firstMedia = Array.isArray(l.media) && l.media[0]?.url ? l.media[0].url : "";
        if (!firstMedia) continue;

        const amount = l.pricing?.amount ?? 0;
        const currency = l.pricing?.currency || "USD";
        const unit = l.pricing?.billingUnit && l.pricing.billingUnit !== "one_time" ? `/${l.pricing.billingUnit}` : "";

        listingPins.push({
            _id: `listing-${l._id?.toString ? l._id.toString() : String(l._id)}`,
            id: l._id?.toString ? l._id.toString() : String(l._id),
            kind: "listing",
            targetType: "listing",
            targetId: l._id?.toString ? l._id.toString() : String(l._id),
            title: l.title || "",
            content: l.description || "",
            category: l.category || "marketplace",
            listingType: l.listingType || "sell",
            priceLabel: `${currency} ${amount}${unit}`,
            locationLabel: l.location?.city || l.location?.label || "Local",
            mediaUrl: firstMedia,
            mediaType: "image",
            aspectRatio: inferAspectRatio("image", i + 2),
            tags: [l.category, l.listingType].filter(Boolean),
            author: l.seller || null,
            likesCount: Number(l.savesCount || 0),
            commentsCount: 0,
            isLiked: false,
            isSaved: false,
            createdAt: l.createdAt,
            score: computeDiscoveryScore({ ...l, savesCount: l.savesCount || 2 }, nowMs),
        });
    }

    const combined = [...postPins, ...listingPins]
        .filter((pin) => matchesExploreCategory(pin, category))
        .sort((a, b) => b.score - a.score || new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    const total = combined.length;
    const start = (page - 1) * limit;
    const data = combined.slice(start, start + limit).map(({ score, ...rest }) => rest);

    return {
        data,
        page,
        limit,
        total,
        hasMore: start + limit < total,
        categories: EXPLORE_CATEGORIES,
    };
}

function aggregateTrendingTags(posts = [], limit = 10) {
    const tagMap = new Map();
    for (const p of posts) {
        if (!p || p.isDeleted || p.moderationStatus === "flagged_hidden") continue;
        const engagement = Number(p.likesCount || 0) + Number(p.commentsCount || 0) + 1;
        const tags = Array.isArray(p.tags) ? p.tags : [];
        for (const rawTag of tags) {
            const tag = String(rawTag || "").trim().toLowerCase();
            if (!tag) continue;
            const prev = tagMap.get(tag) || { tag, postsCount: 0, score: 0, title: p.title || "" };
            prev.postsCount += 1;
            prev.score += engagement;
            if (!prev.title && p.title) prev.title = p.title;
            tagMap.set(tag, prev);
        }
    }
    return [...tagMap.values()]
        .sort((a, b) => b.score - a.score || b.postsCount - a.postsCount)
        .slice(0, limit);
}

module.exports = {
    EXPLORE_CATEGORIES,
    CATEGORY_TAG_MAP,
    inferAspectRatio,
    matchesExploreCategory,
    normalizeExplorePins,
    aggregateTrendingTags,
};
