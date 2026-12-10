import hashlib
import math
import re
from typing import List
import httpx
from .config import settings

EMBED_DIM = 128

STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of",
    "with", "by", "from", "is", "are", "was", "were", "be", "been", "this",
    "that", "it", "as", "we", "you", "they", "i", "not", "can", "will", "just",
}


def deterministic_embedding(text: str, dim: int = EMBED_DIM) -> List[float]:
    """Lightweight deterministic n-gram hash embedding for offline/fallback use."""
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    if not tokens:
        return vec
    for token in tokens:
        if token in STOPWORDS:
            continue
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dim
        sign = 1.0 if (digest[2] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def extract_keywords(text: str, limit: int = 5) -> List[str]:
    counts: dict[str, int] = {}
    for word in re.findall(r"[a-zA-Z]{3,}", (text or "").lower()):
        if word in STOPWORDS:
            continue
        counts[word] = counts.get(word, 0) + 1
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return [w for w, _ in ranked[:limit]]


def extractive_summary(text: str, max_sentences: int = 3) -> str:
    clean = re.sub(r"\s+", " ", (text or "").strip())
    if not clean:
        return ""
    sentences = re.split(r"(?<=[.!?])\s+", clean)
    summary = " ".join(sentences[:max_sentences])
    return summary[:400] + ("..." if len(summary) > 400 else "")


async def generate_text(prompt: str, system_prompt: str = "", fallback: str = "") -> str:
    """Call configured LLM provider (Gemini or OpenAI) with graceful fallback."""
    if settings.LLM_PROVIDER == "gemini" and settings.GEMINI_API_KEY:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.GEMINI_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
        )
        full_prompt = f"{system_prompt}\n\n{prompt}".strip() if system_prompt else prompt
        payload = {"contents": [{"parts": [{"text": full_prompt}]}]}
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(url, json=payload)
                res.raise_for_status()
                data = res.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                if text:
                    return text.strip()
        except Exception:
            pass

    if settings.LLM_PROVIDER == "openai" and settings.OPENAI_API_KEY:
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                    json={"model": settings.OPENAI_MODEL, "messages": messages},
                )
                res.raise_for_status()
                data = res.json()
                text = data["choices"][0]["message"]["content"]
                if text:
                    return text.strip()
        except Exception:
            pass

    return fallback
