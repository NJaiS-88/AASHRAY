"""
Cloud Pinecone + Local ChromaDB Fallback Provenance Retriever for AASHRAY Operational Resource Manuals.
Reuses the already-loaded SentenceTransformer('all-MiniLM-L6-v2') instance from ml_service/app.py.
"""

import os
import re
from pathlib import Path
from typing import Any, Dict, List

import chromadb
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
ML_SERVICE_DIR = BASE_DIR.parent
load_dotenv(ML_SERVICE_DIR / ".env")

PDFS_DIR = BASE_DIR / "pdfs"
VECTOR_STORE_DIR = BASE_DIR / "vector_store"
COLLECTION_NAME = "resource_manuals_v1"

LEGACY_MAP = {
    "water": "drinking_water",
    "food": "food_dry_rations",
    "medical_kits": "medicines_medical_supplies",
}


def _extract_highlighted_snippet(excerpt: str) -> str:
    """Pick 1-2 high-signal sentences that are an exact substring of excerpt."""
    sentences = re.split(r"(?<=[.!?])\s+", excerpt.strip())
    if not sentences:
        return excerpt[:180]
    scored = []
    for idx, sent in enumerate(sentences):
        s = sent.strip()
        if len(s) < 25:
            continue
        score = 0
        if re.search(r"\b\d+(?:\.\d+)?\s*(?:L|liters?|sq\.?\s*m|kcal|mg/L|m|km|hours?|days?|minutes?|persons?|%)\b", s, re.I):
            score += 3
        if re.search(r"\b(?:NDMA|NDRF|MHA|SDRF|MoHFW|CEA|UDMA|IRS|EOC|SOP|Step \d|NEVER|Activate|B_r)\b", s):
            score += 2
        if "Section " in s[:20]:
            score -= 1
        scored.append((score, idx, s))
    if not scored:
        return sentences[0][:220]
    scored.sort(key=lambda x: (-x[0], x[1]))
    best = scored[0][2]
    if best in excerpt:
        return best
    return excerpt[:220]


def _operational_section_bonus(page_num: int, sec_title: str, doc_txt: str) -> float:
    st = (sec_title or "").lower()
    head = (doc_txt or "")[:220].lower()
    if "section 7" in st or "official citations" in st or "bibliography" in st or "section 7:" in head:
        return -0.22
    if any(tag in st for tag in ("section 3", "section 4", "section 2", "playbook", "field deployment", "sizing")):
        return 0.14
    if any(tag in st for tag in ("section 5", "section 6")):
        return 0.06
    if page_num == 1:
        return -0.02
    return 0.04


def _parse_resource_tokens(raw_rids: Any) -> set[str]:
    if isinstance(raw_rids, list):
        return {str(t).strip() for t in raw_rids if str(t).strip()}
    if isinstance(raw_rids, str):
        return {t.strip() for t in raw_rids.split(",") if t.strip()}
    return set()


class ResourceProvenanceRetriever:
    def __init__(self, embedder: Any, base_url: str | None = None):
        self.embedder = embedder
        self.base_url = (base_url or os.getenv("ML_PUBLIC_URL") or "http://127.0.0.1:5001").rstrip("/")

        load_dotenv(ML_SERVICE_DIR / ".env")
        api_key = (os.getenv("PINECONE_API_KEY") or "").strip()

        self.backend = "chromadb"
        self.pc = None
        self.index = None
        self.index_name = (os.getenv("PINECONE_INDEX_NAME") or "aashray-resource-manuals").strip()
        self.namespace = (os.getenv("PINECONE_NAMESPACE") or "resource_manuals_v1").strip()
        self.client = None
        self.collection = None
        self._meta_cache = {}

        if api_key:
            from pinecone import Pinecone

            self.pc = Pinecone(api_key=api_key)
            self.index = self.pc.Index(self.index_name)
            self.backend = "pinecone"
            self.vector_store = f"pinecone:{self.index_name}/{self.namespace}"
        else:
            self.client = chromadb.PersistentClient(path=str(VECTOR_STORE_DIR))
            self.collection = self.client.get_collection(COLLECTION_NAME)
            self.vector_store = f"chromadb:{COLLECTION_NAME}"

    def _query_all_candidates(self, combined_query: str):
        q_emb = self.embedder.encode([combined_query], normalize_embeddings=True).tolist()
        candidates = []

        if self.backend == "pinecone":
            need_meta = len(self._meta_cache) == 0
            res = self.index.query(
                vector=q_emb[0],
                top_k=150,
                namespace=self.namespace,
                include_metadata=need_meta,
            )
            matches = res.matches or []
            missing_meta_ids = [m.id for m in matches if m.id not in self._meta_cache and not m.metadata]
            if missing_meta_ids and not need_meta:
                res = self.index.query(
                    vector=q_emb[0],
                    top_k=150,
                    namespace=self.namespace,
                    include_metadata=True,
                )
                matches = res.matches or []
            for match in matches:
                if match.metadata:
                    self._meta_cache[match.id] = match.metadata
                meta = match.metadata or self._meta_cache.get(match.id) or {}
                sim = round(max(0.0, float(match.score or 0.0)), 4)
                doc_txt = str(meta.get("text") or "")
                tokens = _parse_resource_tokens(meta.get("resource_ids"))
                page_num = int(meta.get("page_number") or 1)
                sec_title = str(meta.get("section_title") or "")
                op_bonus = _operational_section_bonus(page_num, sec_title, doc_txt)
                candidates.append((sim, op_bonus, tokens, doc_txt, meta))
            return candidates

        total_count = max(1, self.collection.count())
        raw = self.collection.query(
            query_embeddings=q_emb,
            n_results=total_count,
            include=["documents", "metadatas", "distances"],
        )
        docs = raw["documents"][0]
        metas = raw["metadatas"][0]
        dists = raw["distances"][0]

        for doc_txt, meta, dist in zip(docs, metas, dists):
            sim = round(max(0.0, 1.0 - float(dist)), 4)
            tokens = _parse_resource_tokens(meta.get("resource_ids"))
            page_num = int(meta.get("page_number") or 1)
            sec_title = str(meta.get("section_title") or "")
            op_bonus = _operational_section_bonus(page_num, sec_title, doc_txt)
            candidates.append((sim, op_bonus, tokens, doc_txt, meta))
        return candidates

    def retrieve_resource_provenance(
        self,
        query_text: str,
        resource_ids: List[str],
        incident_type: str = "",
        top_k: int = 1,
    ) -> Dict[str, Any]:
        if not resource_ids:
            return {
                "resource_provenance": {},
                "retrieved_documents": [],
                "vector_store": self.vector_store,
            }

        combined_query = f"{incident_type} {query_text}".strip() or "disaster emergency resource deployment"
        candidates = self._query_all_candidates(combined_query)

        resource_provenance: Dict[str, List[Dict[str, Any]]] = {}
        doc_summary: Dict[str, Dict[str, Any]] = {}

        for raw_rid in resource_ids:
            rid = LEGACY_MAP.get(raw_rid, raw_rid)
            exact_hits = [c for c in candidates if rid in c[2]]
            if not exact_hits:
                exact_hits = candidates[:1]

            # Prefer Section 2/3/4 operational SOP pages & direct resource-id matches; penalize Section 7 bibliography
            def _rank_key(c):
                sim_val, op_b, _toks, d_txt, m_meta = c
                sec_t = str(m_meta.get("section_title") or "").lower()
                rid_bonus = 0.06 if (rid in d_txt.lower() or rid.replace("_", " ") in sec_t) else 0.0
                return sim_val + op_b + rid_bonus

            exact_hits.sort(key=_rank_key, reverse=True)
            chosen = exact_hits[: max(1, top_k)]

            entries = []
            for sim, _is_op, _tokens, doc_txt, meta in chosen:
                pdf_filename = str(meta["pdf_filename"])
                page_num = int(meta["page_number"])
                pdf_url = f"{self.base_url}/rag/documents/{pdf_filename}#page={page_num}"
                snippet = _extract_highlighted_snippet(doc_txt)
                entries.append({
                    "pdf_filename": pdf_filename,
                    "document_title": str(meta.get("document_title", pdf_filename)),
                    "page_number": page_num,
                    "section_title": str(meta.get("section_title", "")),
                    "official_citation": str(meta.get("official_citation", "")),
                    "similarity_score": sim,
                    "excerpt": doc_txt,
                    "highlighted_snippet": snippet,
                    "pdf_url": pdf_url,
                    "vector_store": self.vector_store,
                })

                if pdf_filename not in doc_summary:
                    doc_summary[pdf_filename] = {
                        "pdf_filename": pdf_filename,
                        "document_title": str(meta.get("document_title", pdf_filename)),
                        "official_citation": str(meta.get("official_citation", "")),
                        "pages": [],
                        "resource_ids": [],
                        "pdf_url": pdf_url,
                        "vector_store": self.vector_store,
                    }
                if page_num not in doc_summary[pdf_filename]["pages"]:
                    doc_summary[pdf_filename]["pages"].append(page_num)
                if rid not in doc_summary[pdf_filename]["resource_ids"]:
                    doc_summary[pdf_filename]["resource_ids"].append(rid)

            resource_provenance[raw_rid] = entries

        for ds in doc_summary.values():
            ds["pages"].sort()

        return {
            "resource_provenance": resource_provenance,
            "retrieved_documents": list(doc_summary.values()),
            "vector_store": self.vector_store,
        }
