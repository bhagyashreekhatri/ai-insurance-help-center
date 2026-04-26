"""
main.py — FastAPI Server
-------------------------
This is the entry point for the backend.

What this file does:
1. Starts the FastAPI web server
2. Builds the vector store + agent ONCE at startup (not on every request)
3. Exposes API endpoints that React Native calls
4. Streams AI responses back to the app using Server-Sent Events (SSE)

Run with: uvicorn main:app --reload --port 8000

Interview explanation:
'FastAPI is a modern Python web framework — similar to Flask but faster
and with automatic API documentation. I chose it because it natively
supports async/await and streaming responses, which are essential for
real-time AI token streaming.'
"""

import os
import json
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv

from rag import build_vector_store
from agent import build_agent, set_vector_store, stream_agent_response

# Load environment variables from .env file (GOOGLE_API_KEY lives here)
load_dotenv()


# ── App State: store vector store + agent globally ────────────────────────────
# We build these ONCE at startup, not on every request
# Building the vector store = embedding 45 docs = takes ~5 seconds
# We don't want users waiting 5 seconds on every chat message
app_state = {
    "vector_store": None,
    "agent": None,
}


# ── Startup/Shutdown Lifecycle ────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Lifespan event: runs setup code when server starts, cleanup when it stops.

    Interview explanation:
    'I use FastAPI's lifespan context manager to build the vector store
    once at server startup. This embeds all 45 FAQs and stores them in memory.
    Every subsequent chat request uses this pre-built store — so search is
    instant (microseconds) instead of re-embedding on every request.'
    """
    print("🚀 Server starting — building vector store and agent...")

    # Build vector store (embeds all 45 FAQs with Gemini)
    vector_store = build_vector_store()
    app_state["vector_store"] = vector_store

    # Share vector store with agent module
    set_vector_store(vector_store)

    # Build the LangGraph agent
    agent = build_agent()
    app_state["agent"] = agent

    print("✅ Server ready — vector store and agent loaded!")
    yield  # Server runs here

    # Cleanup on shutdown (nothing needed for in-memory store)
    print("👋 Server shutting down")


# ── Create FastAPI App ─────────────────────────────────────────────────────────

app = FastAPI(
    title="Insurance Help Center API",
    description="AI-powered insurance assistant using RAG + LangGraph",
    version="1.0.0",
    lifespan=lifespan
)


# ── CORS Middleware ────────────────────────────────────────────────────────────
# CORS = Cross-Origin Resource Sharing
# React Native app runs on a different port/host than this backend
# Without CORS, the browser/app blocks the request for security reasons
# We allow all origins here for development — restrict in production

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],        # Allow any origin (dev mode)
    allow_credentials=True,
    allow_methods=["*"],        # Allow GET, POST, OPTIONS etc.
    allow_headers=["*"],        # Allow all headers
)


# ── Request/Response Models ────────────────────────────────────────────────────

class Message(BaseModel):
    """A single message in the conversation."""
    role: str     # "user" or "assistant"
    content: str  # the message text


class ChatRequest(BaseModel):
    """
    The request body for POST /api/chat

    Interview explanation:
    'Pydantic models give automatic validation and clear API contracts.
    If the client sends a wrong type, FastAPI returns a clear 422 error
    with exactly what field was wrong — no custom validation code needed.'
    """
    message: str              # the current user message
    history: list[Message] = []  # previous conversation messages (for follow-ups)


# ── Health Check Endpoint ──────────────────────────────────────────────────────

@app.get("/health")
async def health_check():
    """
    Simple health check — confirms server and vector store are ready.
    React Native app calls this on startup to verify backend is running.
    """
    return {
        "status": "healthy",
        "vector_store_loaded": app_state["vector_store"] is not None,
        "agent_loaded": app_state["agent"] is not None,
    }


# ── FAQ Browse Endpoint ────────────────────────────────────────────────────────

@app.get("/api/faqs")
async def get_faqs(category: str = None):
    """
    Returns FAQs optionally filtered by category.
    Used by the Home screen and Search screen — no AI needed here.

    Interview explanation:
    'Not everything needs AI. For browsing FAQs by category, a simple
    JSON filter is faster, cheaper, and more reliable than asking an LLM.
    I use AI only where it adds real value — natural language questions.'
    """
    import json
    from pathlib import Path

    data_path = Path(__file__).parent / "data" / "faqs.json"
    with open(data_path) as f:
        faqs = json.load(f)

    # Filter by category if provided
    if category:
        faqs = [faq for faq in faqs if faq["category"].lower() == category.lower()]

    return {"faqs": faqs, "total": len(faqs)}


# ── Search Endpoint ────────────────────────────────────────────────────────────

@app.get("/api/search")
async def search_faqs(q: str = ""):
    """
    Keyword search across FAQ questions, answers, and tags.
    Used by the Search screen for instant results.

    Interview explanation:
    'For the search screen I use simple keyword matching — not semantic search.
    Why? Because users typing in the search bar expect instant results.
    Semantic search requires an API call (latency). Keyword search is local
    and returns results in milliseconds. Right tool for the right job.'
    """
    import json
    from pathlib import Path

    if not q:
        return {"faqs": [], "total": 0}

    data_path = Path(__file__).parent / "data" / "faqs.json"
    with open(data_path) as f:
        faqs = json.load(f)

    query = q.lower()

    # Search in question text, answer text, and tags
    results = [
        faq for faq in faqs
        if query in faq["question"].lower()
        or query in faq["answer"].lower()
        or any(query in tag for tag in faq["tags"])
    ]

    return {"faqs": results, "total": len(results)}


# ── Main Chat Endpoint (with SSE Streaming) ────────────────────────────────────

@app.post("/api/chat")
async def chat(request: ChatRequest):
    """
    The main AI chat endpoint.

    Uses Server-Sent Events (SSE) to stream the response token by token.
    React Native reads the stream and displays words as they arrive.

    Interview explanation:
    'I use SSE (Server-Sent Events) for streaming. SSE is a simple protocol —
    the server keeps the HTTP connection open and sends text chunks prefixed
    with "data: ". The client reads these chunks in real-time. This is simpler
    than WebSockets for one-directional streaming (server → client).'
    """
    if app_state["agent"] is None:
        raise HTTPException(status_code=503, detail="Agent not ready yet")

    # Convert history to list of dicts for the agent
    history = [{"role": msg.role, "content": msg.content} for msg in request.history]

    async def event_generator() -> AsyncGenerator[str, None]:
        """
        Generator function that yields SSE-formatted text chunks.

        SSE format: each message must be prefixed with "data: " and end with "\n\n"
        The client splits on "\n\n" to extract individual chunks.
        """
        try:
            async for chunk in stream_agent_response(
                agent=app_state["agent"],
                user_message=request.message,
                conversation_history=history
            ):
                # SSE format: "data: <content>\n\n"
                yield f"data: {json.dumps({'content': chunk})}\n\n"

            # Send a final "done" event so client knows streaming is complete
            yield f"data: {json.dumps({'done': True})}\n\n"

        except Exception as e:
            # Stream the error back to client instead of crashing
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",  # tells client this is SSE
        headers={
            "Cache-Control": "no-cache",       # don't cache streaming responses
            "X-Accel-Buffering": "no",          # disable nginx buffering (important!)
            "Connection": "keep-alive",
        }
    )


# ── Get FAQ Categories ─────────────────────────────────────────────────────────

@app.get("/api/categories")
async def get_categories():
    """
    Returns all unique FAQ categories with counts.
    Used by the Home screen to display category cards.
    """
    import json
    from pathlib import Path
    from collections import Counter

    data_path = Path(__file__).parent / "data" / "faqs.json"
    with open(data_path) as f:
        faqs = json.load(f)

    # Count FAQs per category
    category_counts = Counter(faq["category"] for faq in faqs)

    # Category icons mapping (for the UI)
    category_icons = {
        "Claims":           "document-text",
        "Policy Terms":     "book-open",
        "Life Insurance":   "heart",
        "Travel Insurance": "airplane",
        "Health Insurance": "medical",
        "Motor Insurance":  "car",
        "Billing":          "card",
        "Home Insurance":   "home",
        "Policy Management":"settings",
        "General":          "information-circle",
    }

    categories = [
        {
            "name":  cat,
            "count": count,
            "icon":  category_icons.get(cat, "folder"),
        }
        for cat, count in sorted(category_counts.items())
    ]

    return {"categories": categories}


# ── Run the server ─────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    # reload=True auto-restarts server when you save a file (great for development)
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
