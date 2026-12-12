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
        self._memory: Dict[str, Dict[str, Any]] = {}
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

    def _ensure_collection(self):
        if not self._client:
            return False
        try:
            collections = [c.name for c in self._client.get_collections().collections]
            if settings.QDRANT_COLLECTION not in collections:
                self._client.create_collection(
                    collection_name=settings.QDRANT_COLLECTION,
                    vectors_config=VectorParams(size=EMBED_DIM, distance=Distance.COSINE),
                )
            return True
        except Exception:
            return False

    def upsert(self, item_id: str, vector: List[float], payload: Dict[str, Any]):
        self._memory[item_id] = {"id": item_id, "vector": vector, "payload": payload}
        if self._ensure_collection():
            try:
                point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, item_id))
                self._client.upsert(
                    collection_name=settings.QDRANT_COLLECTION,
                    points=[PointStruct(id=point_id, vector=vector, payload={"postId": item_id, **payload})],
                )
            except Exception:
                pass

    def search(self, vector: List[float], limit: int = 10, exclude_id: Optional[str] = None) -> List[Dict[str, Any]]:
        if self._ensure_collection():
            try:
                hits = self._client.search(
                    collection_name=settings.QDRANT_COLLECTION,
                    query_vector=vector,
                    limit=limit + (1 if exclude_id else 0),
                )
                results = []
                for h in hits:
                    pid = (h.payload or {}).get("postId") or str(h.id)
                    if exclude_id and pid == exclude_id:
                        continue
                    results.append({"id": pid, "score": float(h.score), "payload": h.payload or {}})
                return results[:limit]
            except Exception:
                pass

        scored = []
        for item_id, entry in self._memory.items():
            if exclude_id and item_id == exclude_id:
                continue
            score = _cosine(vector, entry["vector"])
            scored.append({"id": item_id, "score": round(score, 4), "payload": entry["payload"]})
        scored.sort(key=lambda x: -x["score"])
        return scored[:limit]


vector_store = VectorStore()
