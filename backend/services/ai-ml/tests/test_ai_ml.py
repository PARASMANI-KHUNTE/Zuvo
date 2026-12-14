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


def test_marketplace_listings_semantic_search_and_scam_detection():
    emb = client.post(
        "/internal/ai/listings/embed",
        headers=_headers(),
        json={
            "listingId": "lst_1",
            "title": "2BHK furnished flat near Koramangala",
            "description": "Sunlit balcony apartment with parking",
            "category": "apartments",
            "listingType": "rent",
            "amount": 24000,
            "city": "bengaluru",
        },
    )
    assert emb.status_code == 200
    assert emb.json()["data"]["dimensions"] == 128

    search_res = client.post(
        "/internal/ai/listings/search",
        headers=_headers(),
        json={
            "query": "2BHK furnished flat Koramangala",
            "listingType": "rent",
            "priceMax": 25000,
            "city": "bengaluru",
            "limit": 5,
        },
    )
    assert search_res.status_code == 200
    assert any(hit["id"] == "lst_1" for hit in search_res.json()["data"])

    scam = client.post(
        "/internal/ml/fraud/listing-risk",
        headers=_headers(),
        json={
            "title": "Cheap apartment",
            "description": "Telegram me and send wire transfer gift card only",
            "category": "apartments",
            "amount": 5,
            "knownImageHashes": ["hash123"],
            "imageHashes": ["hash123"],
        },
    )
    assert scam.status_code == 200
    assert scam.json()["data"]["moderationStatus"] == "flagged_hidden"
    assert "off_platform_payment_lure" in scam.json()["data"]["reasons"]
