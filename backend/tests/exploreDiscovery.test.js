const test = require("node:test");
const assert = require("node:assert/strict");
const {
    EXPLORE_CATEGORIES,
    normalizeExplorePins,
    aggregateTrendingTags,
} = require("../services/search/src/utils/exploreDiscovery");

test("Explore Discovery: builds mixed masonry pins, reels, and marketplace items", () => {
    const now = Date.now();
    const posts = [
        {
            _id: "p1",
            title: "Brutalist Concrete Studio",
            content: "Minimal interior study",
            tags: ["architecture", "minimalism"],
            media: [{ url: "https://images.unsplash.com/photo-1.jpg", type: "image" }],
            likesCount: 10,
            commentsCount: 2,
            createdAt: new Date(now - 3600 * 1000).toISOString(),
        },
        {
            _id: "p2",
            title: "WebGPU Shader Reel",
            content: "60fps shader clip",
            tags: ["webgpu", "shaders"],
            media: [{ url: "https://commondatastorage.googleapis.com/demo.mp4", type: "video" }],
            likesCount: 5,
            commentsCount: 1,
            createdAt: new Date(now - 7200 * 1000).toISOString(),
        },
        {
            _id: "p3_hidden",
            moderationStatus: "flagged_hidden",
            media: [{ url: "https://images.unsplash.com/bad.jpg", type: "image" }],
            createdAt: new Date(now).toISOString(),
        },
        {
            _id: "p4_text_only",
            content: "No media here",
            tags: ["design"],
            media: [],
            createdAt: new Date(now).toISOString(),
        },
    ];

    const listings = [
        {
            _id: "l1",
            title: "MacBook Pro M3",
            description: "Mint workstation",
            category: "electronics",
            listingType: "sell",
            pricing: { amount: 2450, currency: "USD", billingUnit: "one_time" },
            location: { city: "Bengaluru" },
            media: [{ url: "https://images.unsplash.com/mac.jpg" }],
            availability: "active",
            savesCount: 4,
            createdAt: new Date(now - 1800 * 1000).toISOString(),
        },
    ];

    const allRes = normalizeExplorePins(posts, listings, { category: "all", page: 1, limit: 12, nowMs: now });
    assert.equal(allRes.total, 3);
    assert.ok(Array.isArray(allRes.categories) && allRes.categories.length === EXPLORE_CATEGORIES.length);
    assert.equal(allRes.data.some((x) => x.kind === "reel" && x.aspectRatio === "tall"), true);
    assert.equal(allRes.data.some((x) => x.kind === "listing" && x.priceLabel === "USD 2450"), true);

    const shortsOnly = normalizeExplorePins(posts, listings, { category: "shorts", nowMs: now });
    assert.equal(shortsOnly.total, 1);
    assert.equal(shortsOnly.data[0].id, "p2");

    const shopOnly = normalizeExplorePins(posts, listings, { category: "marketplace", nowMs: now });
    assert.equal(shopOnly.total, 1);
    assert.equal(shopOnly.data[0].targetType, "listing");
});

test("Explore Discovery: aggregateTrendingTags deduplicates tags and ranks by engagement", () => {
    const posts = [
        { tags: ["Design", "ui"], likesCount: 8, commentsCount: 2 },
        { tags: ["design", "Architecture"], likesCount: 12, commentsCount: 3 },
        { tags: ["ai"], likesCount: 1, commentsCount: 0 },
    ];
    const trends = aggregateTrendingTags(posts, 5);
    assert.equal(trends[0].tag, "design");
    assert.equal(trends[0].postsCount, 2);
    assert.ok(trends.every((t, i, arr) => i === 0 || arr[i - 1].score >= t.score));
});
