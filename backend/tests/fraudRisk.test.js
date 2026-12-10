const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateAuthRisk } = require("../services/auth/src/utils/fraudRisk");

test("evaluateAuthRisk fails open when ai-ml is unreachable", async () => {
    const mockClient = {
        callAiMl: async (_path, _body, fallback) => fallback
    };
    const risk = await evaluateAuthRisk("user@example.com", { ip: "127.0.0.1", get: () => "Mozilla/5.0" }, mockClient);
    assert.equal(risk.action, "allow");
});

test("evaluateAuthRisk returns block action when ai-ml flags high risk", async () => {
    const mockClient = {
        callAiMl: async () => ({ riskScore: 0.95, action: "block", reasons: ["disposable_email"] })
    };
    const risk = await evaluateAuthRisk("bot@mailinator.com", { ip: "127.0.0.1", get: () => "curl/8.0" }, mockClient);
    assert.equal(risk.action, "block");
    assert.equal(risk.riskScore, 0.95);
});
