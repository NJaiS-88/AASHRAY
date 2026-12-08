"""
Ingest all 15 expanded AASHRAY operational resource PDFs into:
1. Local ChromaDB (`resource_manuals_v1` inside `ml_service/knowledge_base/vector_store/`)
2. Cloud Pinecone (`PINECONE_INDEX_NAME` / `PINECONE_NAMESPACE`) when `PINECONE_API_KEY` is set in `ml_service/.env`

Enforces page >= 6 & 30/30 coverage gates and runs the 6-scenario operational retrieval check.
"""

import json
import os
import re
import time
from pathlib import Path

import chromadb
import pymupdf
from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer

BASE_DIR = Path(__file__).resolve().parent
ML_SERVICE_DIR = BASE_DIR.parent
load_dotenv(ML_SERVICE_DIR / ".env")

PDFS_DIR = BASE_DIR / "pdfs"
VECTOR_STORE_DIR = BASE_DIR / "vector_store"
COLLECTION_NAME = "resource_manuals_v1"
RULES_PATH = (
    BASE_DIR.parents[1]
    / "resource_engine"
    / "resource_services"
    / "config"
    / "resource_rules_v2.json"
)


def extract_page_metadata(
    page_text: str,
    pdf_filename: str,
    page_number: int,
    doc_title: str,
    doc_mapped_ids: list[str],
    doc_citations: str,
):
    lines = [ln.strip() for ln in page_text.splitlines() if ln.strip()]
    section_title = lines[0] if lines else f"{pdf_filename} Page {page_number}"

    res_match = re.search(r"\(resource_id:\s*([a-z0-9_]+)\)", page_text)
    if res_match:
        resource_ids = [res_match.group(1)]
    else:
        resource_ids = list(doc_mapped_ids)

    haz_match = re.search(r"Applicable Hazards in Catalog:\s*([^\n]+)", page_text)
    hazard_types = haz_match.group(1).strip() if haz_match else "all_hazards"

    return {
        "section_title": section_title[:180],
        "resource_ids": ",".join(resource_ids),
        "resource_ids_list": [str(r) for r in resource_ids if r],
        "hazard_types": hazard_types[:300],
        "official_citation": doc_citations[:300],
        "document_title": doc_title[:200],
    }


def chunk_page_text(text: str, section_heading: str, max_words: int = 240, overlap_words: int = 40):
    words = text.split()
    if len(words) <= max_words:
        return [text.strip()] if text.strip() else []
    chunks = []
    start = 0
    while start < len(words):
        end = min(len(words), start + max_words)
        body = " ".join(words[start:end]).strip()
        if start > 0 and section_heading and not body.startswith(section_heading[:30]):
            body = f"{section_heading}\n{body}"
        if body:
            chunks.append(body)
        if end >= len(words):
            break
        start = max(0, end - overlap_words)
    return chunks


def _sanitize_pinecone_metadata(meta_chroma: dict, resource_ids_list: list[str], text: str) -> dict:
    clean_text = str(text or "")
    meta = {
        "chunk_id": str(meta_chroma.get("chunk_id") or ""),
        "pdf_filename": str(meta_chroma.get("pdf_filename") or ""),
        "document_title": str(meta_chroma.get("document_title") or ""),
        "page_number": int(meta_chroma.get("page_number") or 1),
        "section_title": str(meta_chroma.get("section_title") or ""),
        "resource_ids": [str(r) for r in resource_ids_list if r],
        "hazard_types": str(meta_chroma.get("hazard_types") or "all_hazards"),
        "official_citation": str(meta_chroma.get("official_citation") or ""),
        "text": clean_text,
    }
    # Ensure total metadata stays well below Pinecone's 40 KB per-record limit
    encoded_len = len(json.dumps(meta, ensure_ascii=False).encode("utf-8"))
    if encoded_len > 36000:
        excess = encoded_len - 35000
        meta["text"] = clean_text[:-excess] if excess < len(clean_text) else clean_text[:4000]
    return meta


def _upsert_to_pinecone(all_ids, all_docs, all_metas_chroma, all_rids_lists, embeddings):
    api_key = (os.getenv("PINECONE_API_KEY") or "").strip()
    if not api_key:
        print("\n=== PINECONE SKIPPED (PINECONE_API_KEY not set) ===")
        return None

    from pinecone import Pinecone, ServerlessSpec

    index_name = (os.getenv("PINECONE_INDEX_NAME") or "aashray-resource-manuals").strip()
    namespace = (os.getenv("PINECONE_NAMESPACE") or "resource_manuals_v1").strip()

    pc = Pinecone(api_key=api_key)
    existing_names = {idx.name for idx in pc.list_indexes()}
    if index_name not in existing_names:
        print(f"\nCreating Pinecone serverless index '{index_name}' (384-dim cosine, aws/us-east-1)...")
        pc.create_index(
            name=index_name,
            dimension=384,
            metric="cosine",
            spec=ServerlessSpec(cloud="aws", region="us-east-1"),
        )
        for _ in range(60):
            desc = pc.describe_index(index_name)
            ready = desc.status.get("ready") if isinstance(desc.status, dict) else getattr(desc.status, "ready", False)
            if ready:
                break
            time.sleep(2)

    index = pc.Index(index_name)

    vectors = []
    max_meta_bytes = 0
    for vec_id, doc_txt, meta_c, rids_list, emb in zip(
        all_ids, all_docs, all_metas_chroma, all_rids_lists, embeddings
    ):
        p_meta = _sanitize_pinecone_metadata(meta_c, rids_list, doc_txt)
        meta_bytes = len(json.dumps(p_meta, ensure_ascii=False).encode("utf-8"))
        if meta_bytes > max_meta_bytes:
            max_meta_bytes = meta_bytes
        vectors.append({
            "id": vec_id,
            "values": emb,
            "metadata": p_meta,
        })

    batch_size = 50
    for i in range(0, len(vectors), batch_size):
        batch = vectors[i : i + batch_size]
        index.upsert(vectors=batch, namespace=namespace)

    # Poll briefly for serverless index consistency
    stats = None
    ns_count = 0
    for _ in range(15):
        time.sleep(2)
        stats = index.describe_index_stats()
        namespaces = stats.get("namespaces") if isinstance(stats, dict) else getattr(stats, "namespaces", {}) or {}
        ns_obj = namespaces.get(namespace)
        ns_count = (
            ns_obj.get("vector_count", 0)
            if isinstance(ns_obj, dict)
            else getattr(ns_obj, "vector_count", 0)
        ) if ns_obj is not None else 0
        if ns_count >= len(vectors):
            break

    print("\n=== PINECONE SUMMARY ===")
    print(f"  Index: {index_name} | Namespace: {namespace}")
    print(f"  Upserted vectors: {len(vectors)} | Max metadata bytes: {max_meta_bytes} (< 40960)")
    print(f"  describe_index_stats() namespace '{namespace}' vector_count: {ns_count}")
    assert ns_count == len(vectors), f"Expected {len(vectors)} vectors in Pinecone '{namespace}', got {ns_count}"
    return index, namespace


def ingest_all():
    pdf_files = sorted(PDFS_DIR.glob("*.pdf"))
    assert len(pdf_files) == 15, f"Expected 15 PDFs, found {len(pdf_files)}"

    print("Loading SentenceTransformer('all-MiniLM-L6-v2')...")
    embedder = SentenceTransformer("all-MiniLM-L6-v2")

    VECTOR_STORE_DIR.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(path=str(VECTOR_STORE_DIR))
    try:
        client.delete_collection(COLLECTION_NAME)
    except Exception:
        pass
    collection = client.create_collection(
        name=COLLECTION_NAME,
        metadata={"hnsw:space": "cosine"},
    )

    all_ids = []
    all_docs = []
    all_metas = []
    all_rids_lists = []
    pdf_stats = []
    indexed_resource_ids = set()

    for pdf_path in pdf_files:
        doc = pymupdf.open(str(pdf_path))
        page_count = len(doc)
        assert page_count >= 6, f"HARD GATE FAILED: {pdf_path.name} has {page_count} pages (< 6)"

        doc_title = (doc.metadata or {}).get("title") or pdf_path.stem
        page1_text = doc[0].get_text("text")
        mapped_m = re.search(r"Mapped Catalog Resource IDs:\s*([^\n]+)", page1_text)
        doc_mapped_ids = [x.strip() for x in mapped_m.group(1).split(",") if x.strip()] if mapped_m else []

        last_page_text = doc[-1].get_text("text")
        cit_lines = []
        for ln in last_page_text.splitlines():
            if any(k in ln for k in ["NDMA", "NDRF", "MHA", "MoHFW", "CEA", "Disaster Management"]):
                cit_lines.append(ln.strip())
        doc_citations = " | ".join(cit_lines[:3]) if cit_lines else "NDMA / NDRF / MHA Official Guidelines"

        total_chars = 0
        pdf_chunks_count = 0

        for page_idx in range(page_count):
            page_num = page_idx + 1
            page_text = doc[page_idx].get_text("text").strip()
            total_chars += len(page_text)
            if not page_text:
                continue
            meta_base = extract_page_metadata(
                page_text, pdf_path.name, page_num, doc_title, doc_mapped_ids, doc_citations
            )
            for rid in meta_base["resource_ids_list"]:
                indexed_resource_ids.add(rid)

            page_chunks = chunk_page_text(page_text, meta_base["section_title"])
            for c_idx, chunk_text in enumerate(page_chunks, start=1):
                chunk_id = f"{pdf_path.stem}_p{page_num}_c{c_idx}"
                all_ids.append(chunk_id)
                all_docs.append(chunk_text)
                all_rids_lists.append(meta_base["resource_ids_list"])
                all_metas.append({
                    "chunk_id": chunk_id,
                    "pdf_filename": pdf_path.name,
                    "document_title": meta_base["document_title"],
                    "page_number": page_num,
                    "section_title": meta_base["section_title"],
                    "resource_ids": meta_base["resource_ids"],
                    "hazard_types": meta_base["hazard_types"],
                    "official_citation": meta_base["official_citation"],
                })
                pdf_chunks_count += 1

        pdf_stats.append((pdf_path.name, page_count, round(pdf_path.stat().st_size / 1024, 2), total_chars, pdf_chunks_count, doc_citations))

    embeddings = embedder.encode(all_docs, normalize_embeddings=True).tolist()
    collection.add(
        ids=all_ids,
        documents=all_docs,
        embeddings=embeddings,
        metadatas=all_metas,
    )

    rules = json.loads(RULES_PATH.read_text(encoding="utf-8")).get("resources", {})
    catalog_ids = set(rules.keys())
    missing = sorted(catalog_ids - indexed_resource_ids)

    print("\n=== 15 EXPANDED PDFs AUDIT ===")
    for name, pages, kb, chars, chunks, _cites in pdf_stats:
        print(f"  {name} | pages={pages} | KB={kb} | chars={chars} | chunks={chunks}")

    print("\n=== CHROMADB SUMMARY ===")
    print(f"  Collection: {COLLECTION_NAME} | Path: {VECTOR_STORE_DIR}")
    print(f"  Total chunks indexed: {len(all_ids)}")
    print(f"  Catalog coverage: {len(indexed_resource_ids & catalog_ids)}/{len(catalog_ids)} (missing={missing})")
    assert not missing, f"Missing catalog resources: {missing}"

    pinecone_res = _upsert_to_pinecone(all_ids, all_docs, all_metas, all_rids_lists, embeddings)

    scenarios = [
        ("Water Purification & Drinking Water", "how to purify contaminated floodwater and minimum drinking water per person"),
        ("Collapsed Structure Rescue & Debris", "best way to perform collapsed structure search and rescue with debris clearance"),
        ("Shelter Space & Camp Sanitation", "temporary shelter space per person and camp sanitation distance from groundwater"),
        ("MHPSS Psychosocial Support", "mental health psychosocial support MHPSS deployment after disaster"),
        ("Boat Rescue & Power Lines", "boat water rescue SOP in urban waterlogging with power lines"),
        ("Cash Assistance SDRF Exclusion", "why cash assistance is excluded from field dispatch under SDRF norms"),
    ]
    print("\n=== 6-SCENARIO OPERATIONAL RETRIEVAL PROOF ===")
    for label, query in scenarios:
        q_emb = embedder.encode([query], normalize_embeddings=True).tolist()
        if pinecone_res is not None:
            p_index, p_ns = pinecone_res
            p_res = p_index.query(vector=q_emb[0], top_k=1, namespace=p_ns, include_metadata=True)
            m = p_res.matches[0]
            meta = m.metadata or {}
            sim = round(float(m.score), 4)
            doc_txt = meta.get("text", "")
        else:
            res = collection.query(query_embeddings=q_emb, n_results=1, include=["documents", "metadatas", "distances"])
            doc_txt = res["documents"][0][0]
            meta = res["metadatas"][0][0]
            sim = round(1.0 - float(res["distances"][0][0]), 4)
        excerpt = " ".join(doc_txt.split())[:180]
        print(f"\n[{label}]")
        print(f"  score={sim} | {meta['pdf_filename']} p.{int(meta['page_number'])} | {meta['section_title']}")
        print(f"  citation: {meta['official_citation']}")
        print(f"  excerpt: {excerpt}...")


if __name__ == "__main__":
    ingest_all()
