import asyncio
import hmac
import math
import os
import re
import time
import uuid
from typing import Any, Dict, List, Optional
from fastapi import Depends, FastAPI, Request, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from pydantic import BaseModel, Field

from .config import settings
from .llm_provider import (
    deterministic_embedding,
    extractive_summary,
    extract_keywords,
    generate_text,
)
from .security import verify_internal_token
from .vector_store import vector_store

app = FastAPI(title="Zuvo AI & ML Service", version="1.0.0")

REQUEST_COUNT = Counter(
    "aiml_http_requests_total",
    "Total HTTP requests to ai-ml-service",
    ["method", "path", "status"],
)
REQUEST_LATENCY = Histogram(
    "aiml_http_request_duration_seconds",
    "HTTP request latency in seconds",
    ["path"],
)


@app.middleware("http")
async def trace_and_metrics_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    response.headers["X-Request-ID"] = request_id
    REQUEST_COUNT.labels(request.method, request.url.path, str(response.status_code)).inc()
    REQUEST_LATENCY.labels(request.url.path).observe(elapsed)
    return response


@app.get("/health")
async def health():
    return {"status": "UP", "service": settings.SERVICE_NAME}


@app.get("/ready")
async def ready(response: Response):
    qdrant_ok = await asyncio.to_thread(vector_store.is_qdrant_healthy)
    qdrant_required = os.getenv("QDRANT_REQUIRED", "false").lower() == "true"
    if qdrant_required and not qdrant_ok:
        response.status_code = 503
        return {
            "status": "DOWN",
            "service": settings.SERVICE_NAME,
            "qdrant": "DOWN",
        }
    return {
        "status": "UP",
        "service": settings.SERVICE_NAME,
        "qdrant": "UP" if qdrant_ok else "FALLBACK_MEMORY",
    }


@app.get("/metrics")
async def metrics(request: Request):
    secret = os.getenv("METRICS_SECRET", "")
    if not secret:
        return Response(status_code=503, content="Metrics endpoint is disabled")
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.startswith("Bearer ") else ""
    if not token or not hmac.compare_digest(token, secret):
        return Response(status_code=401, content="Unauthorized")
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


# --- Pydantic Schemas ---

class SummarizeRequest(BaseModel):
    title: str = ""
    content: str


class AssistRequest(BaseModel):
    mode: str = Field(default="rewrite", description="draft | rewrite | titles | tags")
    prompt: str = ""
    content: str = ""


class QARequest(BaseModel):
    postId: Optional[str] = None
    title: str = ""
    content: str
    question: str


class EmbedRequest(BaseModel):
    postId: str
    title: str = ""
    content: str
    tags: List[str] = Field(default_factory=list)
    status: str = "published"


class SearchRequest(BaseModel):
    query: str
    limit: int = 10


class RelatedRequest(BaseModel):
    postId: str
    title: str = ""
    content: str = ""
    limit: int = 5


class ChatRepliesRequest(BaseModel):
    messages: List[str] = Field(default_factory=list)


class MediaAltRequest(BaseModel):
    url: str
    context: str = ""


class ModerateTextRequest(BaseModel):
    text: str
    contentType: str = "post"
    blockedKeywords: List[str] = Field(default_factory=list)
    toxicityThreshold: float = 0.75


class ModerateMediaRequest(BaseModel):
    url: str
    mediaType: str = "image"


class ListingEmbedRequest(BaseModel):
    listingId: str
    title: str = ""
    description: str = ""
    category: str = "general"
    listingType: str = "sell"
    amount: float = 0.0
    city: str = ""


class ListingSearchRequest(BaseModel):
    query: str
    limit: int = 20
    category: Optional[str] = None
    listingType: Optional[str] = None
    city: Optional[str] = None
    priceMax: Optional[float] = None


class ListingRiskRequest(BaseModel):
    title: str = ""
    description: str = ""
    category: str = ""
    amount: float = 0.0
    knownImageHashes: List[str] = Field(default_factory=list)
    imageHashes: List[str] = Field(default_factory=list)


class RankCandidate(BaseModel):
    id: str
    tags: List[str] = Field(default_factory=list)
    likesCount: int = 0
    commentsCount: int = 0
    ageHours: float = 1.0
    authorAffinity: float = 0.0
    dwellScore: float = 0.0


class RankRequest(BaseModel):
    userInterests: List[str] = Field(default_factory=list)
    candidates: List[RankCandidate] = Field(default_factory=list)
    weights: Optional[dict[str, float]] = None


class AuthRiskRequest(BaseModel):
    email: str = ""
    ip: str = ""
    userAgent: str = ""
    recentAttempts: int = 0


class EngagementFraudRequest(BaseModel):
    eventsPerMinute: float = 0.0
    uniqueTargets: int = 1
    accountAgeHours: float = 100.0


# --- Internal AI Endpoints ---

@app.post("/internal/ai/summarize", dependencies=[Depends(verify_internal_token)])
async def summarize_post(body: SummarizeRequest):
    fallback = extractive_summary(body.content)
    prompt = f"Summarize this article in 2-3 concise bullet points:\n\nTitle: {body.title}\n\n{body.content[:4000]}"
    summary = await generate_text(prompt, system_prompt="You are a concise technical editor.", fallback=fallback)
    tags = extract_keywords(f"{body.title} {body.content}", limit=5)
    return {"success": True, "data": {"summary": summary, "suggestedTags": tags}}


@app.post("/internal/ai/assist", dependencies=[Depends(verify_internal_token)])
async def writing_assist(body: AssistRequest):
    if body.mode == "tags":
        tags = extract_keywords(f"{body.prompt} {body.content}", limit=6)
        return {"success": True, "data": {"tags": tags, "text": ", ".join(tags)}}
    if body.mode == "titles":
        fallback = f"{body.prompt or 'Insights'}: Key Takeaways"
        prompt = f"Suggest 3 punchy blog titles for:\n{body.content[:2000] or body.prompt}"
        text = await generate_text(prompt, fallback=fallback)
        return {"success": True, "data": {"text": text}}

    fallback = (
        f"{body.content.strip()}\n\nKey takeaway: {extractive_summary(body.content, 1)}"
        if body.content.strip()
        else f"Draft outline for: {body.prompt}"
    )
    prompt = (
        f"Mode: {body.mode}\nPrompt: {body.prompt}\nContent:\n{body.content[:4000]}"
    )
    text = await generate_text(prompt, system_prompt="You are an expert writing assistant.", fallback=fallback)
    return {"success": True, "data": {"text": text}}


@app.post("/internal/ai/qa", dependencies=[Depends(verify_internal_token)])
async def article_qa(body: QARequest):
    fallback = extractive_summary(body.content, 2) or "No relevant context found in this article."
    prompt = (
        f"Answer the question strictly based on the article below.\n\n"
        f"Title: {body.title}\nArticle:\n{body.content[:4000]}\n\nQuestion: {body.question}"
    )
    answer = await generate_text(prompt, system_prompt="Answer concisely using only the article.", fallback=fallback)
    return {"success": True, "data": {"answer": answer}}


@app.post("/internal/ai/embed", dependencies=[Depends(verify_internal_token)])
async def embed_post(body: EmbedRequest):
    vec = deterministic_embedding(f"{body.title} {' '.join(body.tags)} {body.content}")
    await asyncio.to_thread(
        vector_store.upsert,
        body.postId,
        vec,
        {"title": body.title, "tags": body.tags, "status": body.status},
    )
    return {"success": True, "data": {"postId": body.postId, "dimensions": len(vec)}}


@app.post("/internal/ai/search", dependencies=[Depends(verify_internal_token)])
async def semantic_search(body: SearchRequest):
    vec = deterministic_embedding(body.query)
    hits = await asyncio.to_thread(vector_store.search, vec, body.limit)
    return {"success": True, "data": hits}


@app.post("/internal/ai/related", dependencies=[Depends(verify_internal_token)])
async def related_posts(body: RelatedRequest):
    vec = deterministic_embedding(f"{body.title} {body.content}")
    hits = await asyncio.to_thread(vector_store.search, vec, body.limit, body.postId)
    return {"success": True, "data": hits}


@app.post("/internal/ai/chat-replies", dependencies=[Depends(verify_internal_token)])
async def smart_chat_replies(body: ChatRepliesRequest):
    last_msg = body.messages[-1].lower() if body.messages else ""
    if "?" in last_msg:
        fallback = "Yes, sounds good! | Let me check and get back to you. | Can you share more details?"
    else:
        fallback = "Got it, thanks! | Sounds great! | Let's do it."
    prompt = f"Suggest 3 short natural chat replies separated by ' | ' for:\n{chr(10).join(body.messages[-5:])}"
    raw = await generate_text(prompt, fallback=fallback)
    replies = [r.strip() for r in raw.split("|") if r.strip()][:3]
    return {"success": True, "data": {"replies": replies or ["Got it!", "Thanks!", "Sounds good!"]}}


@app.post("/internal/ai/media-alt", dependencies=[Depends(verify_internal_token)])
async def media_alt_text(body: MediaAltRequest):
    fallback = f"Media attachment{f' related to {body.context}' if body.context else ''}"
    prompt = f"Write a concise 1-sentence accessibility alt-text for media URL {body.url} in context: {body.context}"
    alt = await generate_text(prompt, fallback=fallback)
    return {"success": True, "data": {"altText": alt}}


# --- Internal ML Endpoints ---

TOXIC_PATTERNS = [
    r"\b(kill yourself|kys|hate speech|slur)\b",
    r"\b(buy now|free crypto|click here fast|win \$1000)\b",
]


@app.post("/internal/ml/moderate/text", dependencies=[Depends(verify_internal_token)])
async def moderate_text(body: ModerateTextRequest):
    lowered = body.text.lower()
    hits = sum(1 for pat in TOXIC_PATTERNS if re.search(pat, lowered))
    keyword_hits = sum(
        1
        for kw in (body.blockedKeywords or [])
        if str(kw).strip() and str(kw).strip().lower() in lowered
    )
    spam_links = len(re.findall(r"https?://", lowered))
    score = min(1.0, hits * 0.55 + keyword_hits * 0.5 + (0.35 if spam_links >= 4 else 0.0))

    threshold = min(1.0, max(0.1, float(body.toxicityThreshold or 0.75)))
    if keyword_hits > 0 or score >= max(0.9, threshold + 0.15):
        status = "flagged_hidden" if keyword_hits > 1 or score >= 0.9 else "needs_review"
    elif score >= min(0.5, threshold):
        status = "needs_review"
    else:
        status = "approved"

    return {
        "success": True,
        "data": {
            "score": round(score, 3),
            "moderationStatus": status,
            "contentType": body.contentType,
            "keywordHits": keyword_hits,
        },
    }


@app.post("/internal/ml/moderate/media", dependencies=[Depends(verify_internal_token)])
async def moderate_media(body: ModerateMediaRequest):
    lowered = body.url.lower()
    flagged = any(tok in lowered for tok in ("nsfw", "explicit", "gore"))
    score = 0.95 if flagged else 0.05
    return {
        "success": True,
        "data": {
            "score": score,
            "moderationStatus": "flagged_hidden" if flagged else "approved",
            "mediaType": body.mediaType,
        },
    }


def _safe_weight(raw: Any, default: float) -> float:
    try:
        val = float(raw)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(val):
        return default
    return max(0.0, min(100.0, val))


@app.post("/internal/ml/rank", dependencies=[Depends(verify_internal_token)])
async def rank_feed(body: RankRequest):
    interests = {t.lower() for t in body.userInterests}
    w = body.weights or {}
    w_interest = _safe_weight(w.get("interest"), 2.5)
    w_affinity = _safe_weight(w.get("affinity"), 2.0)
    w_dwell = _safe_weight(w.get("dwell"), 1.5)
    w_engagement = _safe_weight(w.get("engagement"), 1.2)
    w_freshness = _safe_weight(w.get("freshness"), 3.0)
    ranked = []
    for c in body.candidates:
        overlap = len(interests.intersection({t.lower() for t in c.tags}))
        engagement = (c.likesCount * 1.0 + c.commentsCount * 2.0)
        freshness = 1.0 / (1.0 + max(0.0, c.ageHours) / 12.0)
        score = (
            overlap * w_interest
            + c.authorAffinity * w_affinity
            + c.dwellScore * w_dwell
            + math.log1p(max(0, engagement)) * w_engagement
            + freshness * w_freshness
        )
        ranked.append({"id": c.id, "score": round(score, 4)})

    ranked.sort(key=lambda x: -x["score"])
    return {"success": True, "data": ranked}


DISPOSABLE_DOMAINS = {"mailinator.com", "tempmail.com", "10minutemail.com", "guerrillamail.com"}


@app.post("/internal/ml/fraud/auth-risk", dependencies=[Depends(verify_internal_token)])
async def auth_fraud_risk(body: AuthRiskRequest):
    risk = 0.0
    reasons: List[str] = []
    domain = body.email.split("@")[-1].lower() if "@" in body.email else ""
    if domain in DISPOSABLE_DOMAINS:
        risk += 0.6
        reasons.append("disposable_email")
    if body.recentAttempts >= 10:
        risk += 0.5
        reasons.append("high_velocity")
    elif body.recentAttempts >= 5:
        risk += 0.25
        reasons.append("elevated_velocity")
    if not body.userAgent or "curl" in body.userAgent.lower() or "bot" in body.userAgent.lower():
        risk += 0.2
        reasons.append("automated_ua")

    risk = min(1.0, round(risk, 3))
    action = "block" if risk >= 0.85 else "require_otp" if risk >= 0.5 else "allow"
    return {"success": True, "data": {"riskScore": risk, "action": action, "reasons": reasons}}


@app.post("/internal/ml/fraud/engagement", dependencies=[Depends(verify_internal_token)])
async def engagement_fraud(body: EngagementFraudRequest):
    suspicious = body.eventsPerMinute > 30 or (body.accountAgeHours < 2 and body.eventsPerMinute > 10)
    risk = 0.9 if suspicious else 0.1
    return {"success": True, "data": {"riskScore": risk, "isBot": suspicious}}


@app.post("/internal/ai/listings/embed", dependencies=[Depends(verify_internal_token)])
async def embed_listing(body: ListingEmbedRequest):
    text = f"{body.title} {body.category} {body.listingType} {body.city} {body.description}"
    vec = deterministic_embedding(text)
    await asyncio.to_thread(
        vector_store.upsert,
        body.listingId,
        vec,
        {
            "title": body.title,
            "category": body.category.lower(),
            "listingType": body.listingType.lower(),
            "amount": float(body.amount or 0.0),
            "city": body.city.lower(),
        },
        "listings",
    )
    return {"success": True, "data": {"listingId": body.listingId, "dimensions": len(vec)}}


@app.post("/internal/ai/listings/search", dependencies=[Depends(verify_internal_token)])
async def search_listings(body: ListingSearchRequest):
    vec = deterministic_embedding(body.query)
    filters = {
        "category": body.category,
        "listingType": body.listingType,
        "city": body.city,
        "priceMax": body.priceMax,
    }
    hits = await asyncio.to_thread(vector_store.search, vec, body.limit, None, "listings", filters)
    return {"success": True, "data": hits}


SCAM_PATTERNS = [
    r"\b(telegram me|whatsapp only|wire transfer|western union|gift card only|advance deposit)\b",
    r"\b(double your money|guaranteed return|crypto upfront)\b",
]


@app.post("/internal/ml/fraud/listing-risk", dependencies=[Depends(verify_internal_token)])
async def listing_fraud_risk(body: ListingRiskRequest):
    lowered = f"{body.title} {body.description}".lower()
    reasons: List[str] = []
    score = 0.0

    pattern_hits = sum(1 for pat in SCAM_PATTERNS if re.search(pat, lowered))
    if pattern_hits > 0:
        score += min(0.85, pattern_hits * 0.45)
        reasons.append("off_platform_payment_lure")

    if body.category.lower() in {"real-estate", "apartments", "electronics", "vehicles"} and 0 < body.amount < 15:
        score += 0.35
        reasons.append("unrealistic_low_price")

    duplicate_hashes = set(body.knownImageHashes or []).intersection(set(body.imageHashes or []))
    if duplicate_hashes:
        score += 0.5
        reasons.append("duplicate_stolen_image_hash")

    score = min(1.0, round(score, 3))
    status = "flagged_hidden" if score >= 0.8 else "needs_review" if score >= 0.45 else "approved"
    return {
        "success": True,
        "data": {
            "score": score,
            "moderationStatus": status,
            "reasons": reasons,
        },
    }
