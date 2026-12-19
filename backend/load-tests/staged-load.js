#!/usr/bin/env node
/**
 * Zero-dependency Node.js staged load & failure-mode runner for Zuvo.
 *
 * Ramps concurrent virtual users (default: 10 -> 25 -> 50 -> 100), exercises
 * authenticated + public Super-App endpoints, and runs security/failure probes.
 *
 * Usage:
 *   node backend/load-tests/staged-load.js \
 *     --base-url=http://localhost:5000 \
 *     --email=alex@zuvo.dev \
 *     --password="$LOAD_TEST_PASSWORD" \
 *     --stages=10,25,50,100 \
 *     --duration=8
 */

const { performance } = require("node:perf_hooks");

function parseArgs(argv) {
    const opts = {
        baseUrl: (process.env.API_ORIGIN || "http://127.0.0.1:5000").replace(/\/+$/, ""),
        email: process.env.LOAD_TEST_EMAIL || "",
        password: process.env.LOAD_TEST_PASSWORD || "",
        stages: [10, 25, 50, 100],
        durationSec: 8,
        timeoutMs: 8000,
        mode: "read",
        json: false,
    };
    for (const arg of argv) {
        if (arg.startsWith("--base-url=")) opts.baseUrl = arg.slice(11).replace(/\/+$/, "");
        else if (arg.startsWith("--email=")) opts.email = arg.slice(8);
        else if (arg.startsWith("--password=")) opts.password = arg.slice(11);
        else if (arg.startsWith("--mode=")) opts.mode = arg.slice(7) === "mixed" ? "mixed" : "read";
        else if (arg.startsWith("--stages=")) {
            opts.stages = arg
                .slice(9)
                .split(",")
                .map((n) => Number.parseInt(n.trim(), 10))
                .filter((n) => Number.isFinite(n) && n > 0);
        } else if (arg.startsWith("--duration=")) {
            opts.durationSec = Math.max(1, Number.parseInt(arg.slice(11), 10) || 8);
        } else if (arg.startsWith("--timeout-ms=")) {
            opts.timeoutMs = Math.max(500, Number.parseInt(arg.slice(13), 10) || 8000);
        } else if (arg === "--json") {
            opts.json = true;
        }
    }
    return opts;
}

function percentile(sorted, p) {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number(sorted[idx].toFixed(1));
}

function summarizeLatencies(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    const avg = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
    return {
        min: sorted.length ? Number(sorted[0].toFixed(1)) : 0,
        avg: Number(avg.toFixed(1)),
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
        max: sorted.length ? Number(sorted[sorted.length - 1].toFixed(1)) : 0,
    };
}

async function timedFetch(url, options = {}, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = performance.now();
    try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        await res.arrayBuffer().catch(() => null);
        return {
            ok: res.status >= 200 && res.status < 400,
            status: res.status,
            ms: performance.now() - start,
            error: null,
        };
    } catch (err) {
        return {
            ok: false,
            status: 0,
            ms: performance.now() - start,
            error: err?.name === "AbortError" ? "TIMEOUT" : String(err?.code || err?.message || "NETWORK_ERROR"),
        };
    } finally {
        clearTimeout(timer);
    }
}

async function obtainToken(baseUrl, email, password, timeoutMs) {
    if (!email || !password) return null;
    try {
        const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) return null;
        const body = await res.json();
        return body?.accessToken || null;
    } catch {
        return null;
    }
}

function buildEndpoints(baseUrl, token, mode = "read") {
    const authHeaders = token ? { Authorization: `Bearer ${token}` } : null;
    const list = [
        { name: "health", url: `${baseUrl}/health`, headers: {} },
        { name: "explore", url: `${baseUrl}/api/v1/search/explore?limit=12`, headers: {} },
        { name: "search", url: `${baseUrl}/api/v1/search?q=design&type=all`, headers: {} },
        { name: "trending", url: `${baseUrl}/api/v1/search/trending`, headers: {} },
        { name: "blogs", url: `${baseUrl}/api/v1/blogs?limit=10`, headers: {} },
        { name: "marketplace", url: `${baseUrl}/api/v1/marketplace?limit=10`, headers: {} },
        { name: "orgs", url: `${baseUrl}/api/v1/orgs`, headers: {} },
        { name: "communities", url: `${baseUrl}/api/v1/communities`, headers: {} },
        { name: "streams", url: `${baseUrl}/api/v1/streams`, headers: {} },
        { name: "spaces", url: `${baseUrl}/api/v1/spaces`, headers: {} },
    ];
    if (authHeaders) {
        list.push(
            { name: "feed", url: `${baseUrl}/api/v1/feed?limit=10`, headers: authHeaders },
            { name: "unread", url: `${baseUrl}/api/v1/notifications/unread-count`, headers: authHeaders },
            { name: "stories", url: `${baseUrl}/api/v1/stories/feed`, headers: authHeaders }
        );
        if (mode === "mixed") {
            list.push(
                { name: "feed_for_you", url: `${baseUrl}/api/v1/feed/for-you?limit=10`, headers: authHeaders },
                {
                    name: "events_batch",
                    url: `${baseUrl}/api/v1/events/batch`,
                    method: "POST",
                    headers: { ...authHeaders, "Content-Type": "application/json" },
                    body: JSON.stringify({
                        events: [{ type: "post_impression", postId: "507f1f77bcf86cd799439011", tags: ["loadtest"] }],
                    }),
                }
            );
        }
    }
    return list;
}

async function runStage(vus, durationSec, endpoints, timeoutMs) {
    const endAt = Date.now() + durationSec * 1000;
    const latencies = [];
    const perEndpoint = new Map();
    const statusCounts = {};
    const errors = {};
    let total = 0;
    let okCount = 0;
    let serverErrCount = 0;
    let rateLimited = 0;

    const worker = async (vuIdx) => {
        let cursor = vuIdx % endpoints.length;
        while (Date.now() < endAt) {
            const ep = endpoints[cursor++ % endpoints.length];
            const res = await timedFetch(
                ep.url,
                { method: ep.method || "GET", headers: ep.headers, ...(ep.body ? { body: ep.body } : {}) },
                timeoutMs
            );
            total += 1;
            latencies.push(res.ms);
            let bucket = perEndpoint.get(ep.name);
            if (!bucket) {
                bucket = { count: 0, ok: 0, rateLimited: 0, errors: 0, samples: [] };
                perEndpoint.set(ep.name, bucket);
            }
            bucket.count += 1;
            bucket.samples.push(res.ms);
            if (res.ok) bucket.ok += 1;
            if (res.status === 429) bucket.rateLimited += 1;
            if (res.status >= 500 || res.status === 0) bucket.errors += 1;

            statusCounts[String(res.status)] = (statusCounts[String(res.status)] || 0) + 1;
            if (res.ok) okCount += 1;
            if (res.status === 429) rateLimited += 1;
            if (res.status >= 500 || res.status === 0) serverErrCount += 1;
            if (res.error) errors[res.error] = (errors[res.error] || 0) + 1;
        }
    };

    const startWall = performance.now();
    await Promise.all(Array.from({ length: vus }, (_, i) => worker(i)));
    const elapsedSec = Math.max(0.001, (performance.now() - startWall) / 1000);

    const endpointStats = {};
    for (const [name, b] of perEndpoint.entries()) {
        endpointStats[name] = {
            count: b.count,
            ok: b.ok,
            rateLimited: b.rateLimited,
            errors: b.errors,
            latencyMs: summarizeLatencies(b.samples),
        };
    }

    return {
        vus,
        durationSec: Number(elapsedSec.toFixed(2)),
        totalRequests: total,
        okRequests: okCount,
        rps: Number((total / elapsedSec).toFixed(1)),
        okRps: Number((okCount / elapsedSec).toFixed(1)),
        serverErrors: serverErrCount,
        errorRatePct: total ? Number(((serverErrCount / total) * 100).toFixed(2)) : 0,
        rateLimited,
        latencyMs: summarizeLatencies(latencies),
        statusCounts,
        errors,
        endpointStats,
    };
}

async function runFailureProbes(baseUrl, timeoutMs) {
    const probes = [
        {
            name: "unauth_feed_401",
            url: `${baseUrl}/api/v1/feed`,
            expected: [401],
        },
        {
            name: "invalid_stream_id_400",
            url: `${baseUrl}/api/v1/streams/not-an-object-id`,
            expected: [400],
        },
        {
            name: "internal_auth_blocked_404",
            url: `${baseUrl}/api/v1/auth/internal/users`,
            expected: [404],
        },
        {
            name: "internal_orgs_blocked_404",
            url: `${baseUrl}/api/v1/orgs/internal/probe`,
            expected: [404],
        },
        {
            name: "encoded_internal_blocked_404",
            url: `${baseUrl}/api/v1/auth/%69nternal/users`,
            expected: [404],
        },
        {
            name: "invalid_marketplace_geo_400",
            url: `${baseUrl}/api/v1/marketplace?lat=999&lng=0`,
            expected: [400],
        },
        {
            name: "malformed_json_400",
            url: `${baseUrl}/api/v1/auth/login`,
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{not-json",
            expected: [400],
        },
    ];

    const results = [];
    for (const p of probes) {
        const res = await timedFetch(
            p.url,
            { method: p.method || "GET", headers: p.headers || {}, ...(p.body ? { body: p.body } : {}) },
            timeoutMs
        );
        results.push({
            name: p.name,
            expected: p.expected,
            actual: res.status,
            passed: p.expected.includes(res.status),
            latencyMs: Number(res.ms.toFixed(1)),
            error: res.error,
        });
    }
    return results;
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));
    const token = await obtainToken(opts.baseUrl, opts.email, opts.password, opts.timeoutMs);
    const endpoints = buildEndpoints(opts.baseUrl, token, opts.mode);

    const stageResults = [];
    for (const vus of opts.stages) {
        const r = await runStage(vus, opts.durationSec, endpoints, opts.timeoutMs);
        stageResults.push(r);
    }
    const probes = await runFailureProbes(opts.baseUrl, opts.timeoutMs);
    const report = {
        baseUrl: opts.baseUrl,
        mode: opts.mode,
        authenticated: Boolean(token),
        stages: stageResults,
        failureProbes: probes,
    };

    if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
    } else {
        console.log(`Zuvo Staged Load Report (${opts.baseUrl}, mode=${opts.mode}, auth=${report.authenticated})`);
        for (const s of stageResults) {
            console.log(
                `  VUs=${s.vus} | req=${s.totalRequests} | RPS=${s.rps} (okRPS=${s.okRps}) | p50=${s.latencyMs.p50}ms p95=${s.latencyMs.p95}ms p99=${s.latencyMs.p99}ms | err=${s.errorRatePct}% | 429=${s.rateLimited}`
            );
        }
        console.log("Failure & Security Probes:");
        for (const p of probes) {
            console.log(`  [${p.passed ? "PASS" : "FAIL"}] ${p.name}: expected=${p.expected.join("|")} actual=${p.actual} (${p.latencyMs}ms)`);
        }
    }

    const failedProbes = probes.some((p) => !p.passed);
    const highErrors = stageResults.some((s) => s.errorRatePct >= 20);
    process.exit(failedProbes || highErrors ? 1 : 0);
}

if (require.main === module) {
    main().catch((err) => {
        console.error(err);
        process.exit(1);
    });
}

module.exports = { parseArgs, percentile, summarizeLatencies, buildEndpoints };
