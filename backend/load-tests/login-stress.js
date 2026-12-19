import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
    stages: [
        { duration: '15s', target: 10 },
        { duration: '30s', target: 25 },
        { duration: '15s', target: 0 },
    ],
    thresholds: {
        http_req_duration: ['p(95)<1000'],
    },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:5000/api/v1';
const TEST_EMAIL = __ENV.LOAD_TEST_EMAIL || 'loadtest@example.com';
const TEST_PASSWORD = __ENV.LOAD_TEST_PASSWORD || 'invalid-load-check';

export default function () {
    const payload = JSON.stringify({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
    });

    const res = http.post(`${BASE_URL}/auth/login`, payload, {
        headers: { 'Content-Type': 'application/json' },
    });

    check(res, {
        'login status is 200, 401, or 429': (r) => [200, 401, 429].includes(r.status),
    });

    sleep(1);
}
