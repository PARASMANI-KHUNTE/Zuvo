import math
import uuid
from typing import Any, Dict, List, Optional
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from .config import settings
from .llm_provider import EMBED_DIM


def _cosine(a: List[float], b: List[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


class VectorStore:
    def __init__(self):
        self._collections_mem: Dict[str, Dict[str, Dict[str, Any]]] = {}
        self._ensured_collections: set[str] = set()
        self._client: Optional[QdrantClient] = None
        try:
            self._client = QdrantClient(url=settings.QDRANT_URL, timeout=2.0)
        except Exception:
            self._client = None

    def is_qdrant_healthy(self) -> bool:
        if not self._client:
            return False
        try:
            self._client.get_collections()
            return True
        except Exception:
            return False

    def _ensure_collection(self, collection_name: Optional[str] = None):
        target = collection_name or settings.QDRANT_COLLECTION
        if not self._client:
            return False
        if target in self._ensured_collections:
            return True
        try:
            collections = [c.name for c in self._client.get_collections().collections]
            if target not in collections:
                self._client.create_collection(
                    collection_name=target,
                    vectors_config=VectorParams(size=EMBED_DIM, distance=Distance.COSINE),
                )
            self._ensured_collections.add(target)
            return True
        except Exception:
            return False

    def upsert(self, item_id: str, vector: List[float], payload: Dict[str, Any], collection_name: Optional[str] = None):
        target = collection_name or settings.QDRANT_COLLECTION
        if self._ensure_collection(target):
            try:
                point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{target}:{item_id}"))
                self._client.upsert(
                    collection_name=target,
                    points=[PointStruct(id=point_id, vector=vector, payload={"postId": item_id, "itemId": item_id, **payload})],
                )
                return
            except Exception:
                self._ensured_collections.discard(target)
        # Fallback to bounded in-memory store only when Qdrant is unavailable
        bucket = self._collections_mem.setdefault(target, {})
        if len(bucket) >= 5000 and item_id not in bucket:
            bucket.pop(next(iter(bucket)))
        bucket[item_id] = {"id": item_id, "vector": vector, "payload": payload}

    @staticmethod
    def _matches_filters(payload: Dict[str, Any], filters: Optional[Dict[str, Any]] = None) -> bool:
        if not filters:
            return True
        if filters.get("category") and str(payload.get("category", "")).lower() != str(filters["category"]).lower():
            return False
        if filters.get("listingType") and str(payload.get("listingType", "")).lower() != str(filters["listingType"]).lower():
            return False
        if filters.get("city") and str(filters["city"]).lower() not in str(payload.get("city", "")).lower():
            return False
        price_max = filters.get("priceMax")
        if price_max is not None:
            try:
                if float(payload.get("amount", 0)) > float(price_max):
                    return False
            except (TypeError, ValueError):
                return False
        return True

    def search(
        self,
        vector: List[float],
        limit: int = 10,
        exclude_id: Optional[str] = None,
        collection_name: Optional[str] = None,
        filters: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        target = collection_name or settings.QDRANT_COLLECTION
        if self._ensure_collection(target):
            try:
                hits = self._client.search(
                    collection_name=target,
                    query_vector=vector,
                    limit=max(limit * 3, limit + 10),
                )
                results = []
                for h in hits:
                    payload = h.payload or {}
                    pid = payload.get("itemId") or payload.get("postId") or str(h.id)
                    if exclude_id and pid == exclude_id:
                        continue
                    if not self._matches_filters(payload, filters):
                        continue
                    results.append({"id": pid, "score": float(h.score), "payload": payload})
                return results[:limit]
            except Exception:
                pass

        bucket = self._collections_mem.get(target, {})
        scored = []
        for item_id, entry in bucket.items():
            if exclude_id and item_id == exclude_id:
                continue
            if not self._matches_filters(entry["payload"], filters):
                continue
            score = _cosine(vector, entry["vector"])
            scored.append({"id": item_id, "score": round(score, 4), "payload": entry["payload"]})
        scored.sort(key=lambda x: -x["score"])
        return scored[:limit]


vector_store = VectorStore()
