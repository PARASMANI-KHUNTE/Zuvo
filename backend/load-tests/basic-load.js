import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
    stages: [
        { duration: '15s', target: 10 },
        { duration: '30s', target: 25 },
        { duration: '30s', target: 50 },
        { duration: '30s', target: 100 },
        { duration: '15s', target: 0 },
    ],
    thresholds: {
        http_req_duration: ['p(95)<750'],
        http_req_failed: ['rate<0.05'],
    },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:5000/api/v1';
const TEST_EMAIL = __ENV.LOAD_TEST_EMAIL || 'alex@zuvo.dev';
const TEST_PASSWORD = __ENV.LOAD_TEST_PASSWORD || '';

export function setup() {
    if (!TEST_PASSWORD) return { token: null };
    const res = http.post(
        `${BASE_URL}/auth/login`,
        JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
        { headers: { 'Content-Type': 'application/json' } }
    );
    if (res.status !== 200) return { token: null };
    const body = res.json();
    return { token: body?.accessToken || null };
}

export default function (data) {
    const authHeaders = data?.token
        ? { headers: { Authorization: `Bearer ${data.token}` } }
        : {};

    const explore = http.get(`${BASE_URL}/search/explore?limit=12`);
    check(explore, { 'explore 200': (r) => r.status === 200 });

    const blogs = http.get(`${BASE_URL}/blogs?limit=10`);
    check(blogs, { 'blogs 200': (r) => r.status === 200 });

    const market = http.get(`${BASE_URL}/marketplace?limit=10`);
    check(market, { 'marketplace 200': (r) => r.status === 200 });

    const orgs = http.get(`${BASE_URL}/orgs`);
    check(orgs, { 'orgs 200': (r) => r.status === 200 });

    const communities = http.get(`${BASE_URL}/communities`);
    check(communities, { 'communities 200': (r) => r.status === 200 });

    if (data?.token) {
        const feed = http.get(`${BASE_URL}/feed?limit=10`, authHeaders);
        check(feed, { 'feed 200': (r) => r.status === 200 });
    }

    sleep(1);
}
