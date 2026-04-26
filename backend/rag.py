"""
rag.py — LangChain RAG Pipeline
--------------------------------
RAG = Retrieval Augmented Generation

What this file does:
1. LOAD   → Read all 45 FAQs from faqs.json
2. EMBED  → Convert each FAQ into a vector using FastEmbed (local, ONNX-based)
3. STORE  → Keep all vectors in memory (InMemoryVectorStore)
4. SEARCH → When user asks a question, find the 3 most relevant FAQs

WHY RAG?
Without RAG → LLM answers from training data (may hallucinate).
With RAG    → LLM answers from OUR insurance FAQs (grounded, accurate).

ARCHITECTURE:
- Embeddings: FastEmbed runs locally via ONNX Runtime (no PyTorch needed)
- LLM Generation: Groq llama3-70b (cloud API, blazing fast)

Interview explanation:
'I separated embeddings from generation deliberately.
Embeddings are computed once at startup using FastEmbed — a lightweight
ONNX-based library with no heavy ML framework dependencies.
Groq handles all LLM generation. This makes the system lean, fast,
and reliable across different environments.'
"""

import json
import os
from pathlib import Path

from langchain_community.embeddings.fastembed import FastEmbedEmbeddings
from langchain_core.vectorstores import InMemoryVectorStore
from langchain_core.documents import Document


# ── Step 1: Load FAQs from JSON ────────────────────────────────────────────────

def load_faqs() -> list[dict]:
    """Read all 45 insurance FAQs from our knowledge base."""
    data_path = Path(__file__).parent / "data" / "faqs.json"
    with open(data_path, "r", encoding="utf-8") as f:
        return json.load(f)


# ── Step 2: Convert FAQs into LangChain Documents ─────────────────────────────

def faqs_to_documents(faqs: list[dict]) -> list[Document]:
    """
    Convert each FAQ into a LangChain Document.
    Combines question + answer so both are searchable.
    """
    documents = []
    for faq in faqs:
        content = f"Question: {faq['question']}\nAnswer: {faq['answer']}"
        doc = Document(
            page_content=content,
            metadata={
                "id":         faq["id"],
                "category":   faq["category"],
                "question":   faq["question"],
                "tags":       faq["tags"],
                "source_url": faq["source_url"],
            }
        )
        documents.append(doc)
    return documents


# ── Step 3: Build Vector Store ─────────────────────────────────────────────────

def build_vector_store() -> InMemoryVectorStore:
    """
    Embeds all 45 FAQs and stores them in memory.

    Uses FastEmbed with BAAI/bge-small-en-v1.5 model:
    - Downloads ~50MB ONNX model on first run, cached forever
    - Runs via ONNX Runtime — no PyTorch, no NumPy version conflicts
    - Fast and accurate for semantic search

    Interview explanation:
    'FastEmbed uses ONNX Runtime instead of PyTorch for inference.
    This eliminates the entire PyTorch/NumPy dependency chain,
    making deployment simpler and startup faster. The BAAI/bge model
    is a state-of-the-art embedding model that outperforms older models
    like all-MiniLM on most benchmarks.'
    """
    print("📦 Loading FastEmbed model (downloads ~50MB ONNX model on first run)...")

    embeddings = FastEmbedEmbeddings(
        model_name="BAAI/bge-small-en-v1.5"  # small, fast, high quality
    )

    print("✅ Embedding model ready")

    faqs = load_faqs()
    documents = faqs_to_documents(faqs)

    print(f"📚 Embedding {len(documents)} FAQ documents...")

    vector_store = InMemoryVectorStore.from_documents(
        documents=documents,
        embedding=embeddings
    )

    print(f"✅ Vector store ready — {len(documents)} FAQs indexed")
    return vector_store


# ── Step 4: Retrieve relevant FAQs ────────────────────────────────────────────

def retrieve_relevant_faqs(
    vector_store: InMemoryVectorStore,
    question: str,
    top_k: int = 3
) -> list[dict]:
    """
    Find the top_k most semantically relevant FAQs for a question.
    Uses cosine similarity between question vector and FAQ vectors.
    """
    results = vector_store.similarity_search(query=question, k=top_k)

    retrieved = []
    for doc in results:
        retrieved.append({
            "question":   doc.metadata["question"],
            "answer":     doc.page_content.split("Answer: ", 1)[-1],
            "category":   doc.metadata["category"],
            "source_url": doc.metadata["source_url"],
            "id":         doc.metadata["id"],
        })
    return retrieved


# ── Format context for LLM prompt ─────────────────────────────────────────────

def format_context(retrieved_faqs: list[dict]) -> str:
    """Format retrieved FAQs into a context block injected into the LLM prompt."""
    context_parts = []
    for i, faq in enumerate(retrieved_faqs, 1):
        context_parts.append(
            f"[Source {i}] Category: {faq['category']}\n"
            f"Q: {faq['question']}\n"
            f"A: {faq['answer']}"
        )
    return "\n\n---\n\n".join(context_parts)
