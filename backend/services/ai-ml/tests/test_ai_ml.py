import os
from fastapi.testclient import TestClient

os.environ.setdefault("INTERNAL_SERVICE_TOKEN", "test-internal-token")
from app.main import app
from app.config import settings

if not settings.INTERNAL_SERVICE_TOKEN:
    settings.INTERNAL_SERVICE_TOKEN = os.environ["INTERNAL_SERVICE_TOKEN"]

client = TestClient(app)


def _headers():
    return {"X-Internal-Token": settings.INTERNAL_SERVICE_TOKEN}


def test_health_and_ready():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "UP"

    ready = client.get("/ready")
    assert ready.status_code == 200


def test_summarize_and_embed_and_search():
    res = client.post(
        "/internal/ai/summarize",
        headers=_headers(),
        json={"title": "Circuit Breakers", "content": "Opossum circuit breakers prevent cascading failures in distributed microservices."},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert len(data["summary"]) > 0
    assert "circuit" in data["suggestedTags"] or "breakers" in data["suggestedTags"]

    embed_res = client.post(
        "/internal/ai/embed",
        headers=_headers(),
        json={"postId": "p1", "title": "Circuit Breakers", "content": "Opossum resilience pattern", "tags": ["resilience"]},
    )
    assert embed_res.status_code == 200
    assert embed_res.json()["data"]["dimensions"] == 128

    search_res = client.post(
        "/internal/ai/search",
        headers=_headers(),
        json={"query": "resilience circuit breaker", "limit": 5},
    )
    assert search_res.status_code == 200
    assert any(hit["id"] == "p1" for hit in search_res.json()["data"])


def test_moderation_and_fraud_and_rank():
    mod_ok = client.post("/internal/ml/moderate/text", headers=_headers(), json={"text": "Great technical post!"})
    assert mod_ok.status_code == 200
    assert mod_ok.json()["data"]["moderationStatus"] == "approved"

    mod_community = client.post(
        "/internal/ml/moderate/text",
        headers=_headers(),
        json={"text": "Check out suspiciouspromo deal", "blockedKeywords": ["suspiciouspromo"], "toxicityThreshold": 0.45},
    )
    assert mod_community.status_code == 200
    assert mod_community.json()["data"]["moderationStatus"] in ("needs_review", "flagged_hidden")
    assert mod_community.json()["data"]["keywordHits"] == 1

    fraud = client.post(
        "/internal/ml/fraud/auth-risk",
        headers=_headers(),
        json={"email": "bot@mailinator.com", "recentAttempts": 12, "userAgent": "curl/8.0"},
    )
    assert fraud.status_code == 200
    assert fraud.json()["data"]["action"] == "block"

    rank = client.post(
        "/internal/ml/rank",
        headers=_headers(),
        json={
            "userInterests": ["ai", "python"],
            "candidates": [
                {"id": "low", "tags": ["cooking"], "likesCount": 1, "ageHours": 48},
                {"id": "high", "tags": ["ai", "python"], "likesCount": 20, "ageHours": 1},
            ],
        },
    )
    assert rank.status_code == 200
    assert rank.json()["data"][0]["id"] == "high"
