# 🛡️ AI Insurance Help Center

A modern AI-powered customer support portal for **Great Eastern Insurance**.
Built with **Next.js 16 + Python FastAPI + LangGraph + RAG**.

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────┐
│              Next.js 16 (App Router) — Frontend           │
│                                                           │
│   /          → Home (category grid + hero search)         │
│   /search    → Search (debounced keyword + FAQ accordion) │
│   /chat      → AI Chat (SSE token streaming)              │
│                                                           │
│   web/lib/api.ts  → all API calls centralised here        │
│   Tailwind v4 + lucide-react                              │
└───────────────────────┬──────────────────────────────────┘
                        │ HTTP + Server-Sent Events (SSE)
┌───────────────────────▼──────────────────────────────────┐
│              Python FastAPI — Backend                      │
│                                                           │
│  GET  /api/categories → 10 categories with counts         │
│  GET  /api/faqs       → FAQs filtered by category         │
│  GET  /api/search     → keyword search across FAQs        │
│  POST /api/chat       → SSE streaming AI response         │
│                                                           │
│  LangGraph ReAct Agent (Reason + Act loop)                │
│    └── Tool: retrieve_faq()                               │
│         └── LangChain InMemoryVectorStore                 │
│              └── FastEmbed ONNX embeddings                │
│                   └── BAAI/bge-small-en-v1.5              │
│                        └── faqs.json (45 FAQs)            │
│                                                           │
│  Groq llama-3.3-70b-versatile → LLM generation           │
└──────────────────────────────────────────────────────────┘
```

### Data flow for a chat message

1. User types a question → `POST /api/chat`
2. LangGraph ReAct agent **reasons**: "I should search the knowledge base"
3. Agent **acts**: calls `retrieve_faq(question)` tool
4. Tool embeds the question with FastEmbed → cosine similarity search → returns top 3 FAQs
5. Agent receives FAQs as context → **reasons**: "I can now answer accurately"
6. Groq llama-3.3-70b generates a grounded answer
7. Response streamed back token-by-token via SSE → user sees words appear in real time

---

## AI Provider

**Groq** — [https://console.groq.com](https://console.groq.com)

| Component | Model / Library | Purpose |
|---|---|---|
| LLM | `llama-3.3-70b-versatile` on Groq | Chat generation — ultra-fast LPU hardware |
| Embeddings | `BAAI/bge-small-en-v1.5` via FastEmbed | Local ONNX inference, no PyTorch needed |
| Agent | LangGraph `create_react_agent` | ReAct reasoning loop with tool calling |
| RAG | LangChain `InMemoryVectorStore` | Semantic FAQ retrieval |

**Why Groq?** Groq's LPU hardware delivers near-instant responses (~1s total). Free tier allows 30 req/min. Single API key covers all LLM calls.

**Why FastEmbed?** ONNX-based runtime with no PyTorch dependency — lightweight, fast, and reliable across environments. The `BAAI/bge-small-en-v1.5` model (~50MB, downloads once) outperforms older models on retrieval benchmarks.

---

## Setup Instructions

### Prerequisites

- **Python 3.11** — `brew install python@3.11` *(3.12+ breaks some dependencies)*
- **Node.js 18+** — `brew install node`
- **Groq API key** — free at [https://console.groq.com](https://console.groq.com)

---

### Step 1 — Clone

```bash
git clone <repo-url>
cd insurance-help-center
```

---

### Step 2 — Backend setup

```bash
cd backend

# Create virtual environment with Python 3.11
/usr/local/bin/python3.11 -m venv venv
source venv/bin/activate          # Mac/Linux
# venv\Scripts\activate           # Windows

# Install dependencies
pip install -r requirements.txt

# Configure API key
cp .env.example .env
# Edit .env → set GROQ_API_KEY=your_key_here
```

---

### Step 3 — Start backend

```bash
# From backend/ with venv activated
uvicorn main:app --reload --port 8000
```

Expected output:
```
🚀 Server starting — building vector store and agent...
📦 Loading FastEmbed model (downloads ~50MB on first run)...
✅ Embedding model ready
📚 Embedding 45 FAQ documents...
✅ Vector store ready — 45 FAQs indexed
✅ Server ready — vector store and agent loaded!
```

Verify: [http://localhost:8000/health](http://localhost:8000/health)

---

### Step 4 — Frontend setup

```bash
cd web
npm install
```

---

### Step 5 — Start frontend

```bash
npm run dev
```

Open: **[http://localhost:3000](http://localhost:3000)**

---

## Environment Configuration

| Variable | Required | Description | Where to get |
|---|---|---|---|
| `GROQ_API_KEY` | ✅ Yes | Groq LLM API key | [console.groq.com](https://console.groq.com) |
| `LANGCHAIN_TRACING_V2` | Optional | Enable LangSmith tracing | [smith.langchain.com](https://smith.langchain.com) |
| `LANGCHAIN_API_KEY` | Optional | LangSmith API key | [smith.langchain.com](https://smith.langchain.com) |
| `NEXT_PUBLIC_API_URL` | Optional | Backend URL override | Default: `http://localhost:8000` |

Copy `backend/.env.example` to `backend/.env` and fill in your values.

---

## Tradeoffs and Assumptions

| Decision | Tradeoff Made | Production Alternative |
|---|---|---|
| **InMemoryVectorStore** | No persistence — vector store rebuilds on every server restart (~5s) | Supabase pgvector, Pinecone, Chroma |
| **Static faqs.json** | Content updates require editing JSON manually | CMS (Contentful, Sanity) + ingestion pipeline |
| **FastEmbed local model** | ~50MB download on first run; slower cold start | Hosted embedding API (OpenAI, Voyage) |
| **Groq free tier** | 30 req/min rate limit | Paid Groq tier or OpenAI GPT-4o |
| **Single LangGraph tool** | Simple, but can only do one thing (retrieve FAQs) | Multiple tools: file a claim, check policy, escalate |
| **Keyword search** for `/search` endpoint | No semantic matching — misses synonyms | Use vector store similarity search for all search |
| **No auth** | Anyone with the URL can use the chat | Add JWT/session auth for production |
| **Conversation stored in client state** | History lost on page refresh | Persist to DB (Postgres, Redis) with session ID |

**Assumptions:**
- FAQs sourced from Great Eastern's public guides page and augmented with AI-generated content covering all 10 insurance categories
- The vector store holds 45 FAQs — suitable for a demo; production would have hundreds of documents
- Single-user demo — no multi-tenancy or rate limiting implemented

---

## Sample Questions to Demo

These are the exact questions from the challenge brief — all answered correctly:

| Question | Tests |
|---|---|
| "How do I submit a car accident claim?" | Motor Claims RAG retrieval |
| "What does deductible mean in my policy?" | Policy Terms understanding |
| "Am I covered if my luggage is lost during travel?" | Travel Insurance lookup |
| "How long does it take to process a claim?" | Claims timeline retrieval |
| "What is the difference between term and whole life insurance?" | Life Insurance comparison |

---

## Project Structure

```
insurance-help-center/
│
├── backend/                     ← Python FastAPI server
│   ├── main.py                  ← Server entry point, all API endpoints, SSE streaming
│   ├── agent.py                 ← LangGraph ReAct agent + retrieve_faq tool
│   ├── rag.py                   ← FastEmbed embeddings + InMemoryVectorStore pipeline
│   ├── data/
│   │   └── faqs.json            ← 45 curated insurance FAQs (10 categories)
│   ├── requirements.txt         ← Python dependencies
│   └── .env.example             ← Environment variable template
│
├── web/                         ← Next.js 16 frontend
│   ├── app/
│   │   ├── layout.tsx           ← Root layout: sticky navbar + footer
│   │   ├── globals.css          ← Tailwind v4 + brand color tokens
│   │   ├── page.tsx             ← Home: hero search, 10 category cards, popular FAQs
│   │   ├── search/
│   │   │   └── page.tsx         ← Search: debounced input, category filters, FAQ accordion
│   │   └── chat/
│   │       └── page.tsx         ← AI Chat: SSE streaming, conversation history, suggestions
│   └── lib/
│       └── api.ts               ← All API calls centralised (typed, single source of truth)
│
├── .gitignore
└── README.md
```

---

## API Reference

```
GET  /health                     → readiness + vector store status
GET  /api/categories             → [{name, count, icon}] × 10
GET  /api/faqs?category=Claims   → filtered FAQ list
GET  /api/search?q=deductible    → keyword search results
POST /api/chat                   → SSE streaming AI response
```

**POST /api/chat request:**
```json
{
  "message": "How do I file a motor claim?",
  "history": [
    { "role": "user",      "content": "previous question" },
    { "role": "assistant", "content": "previous answer"   }
  ]
}
```

**POST /api/chat SSE response:**
```
data: {"content": "To"}\n\n
data: {"content": " file"}\n\n
data: {"content": " a motor claim..."}\n\n
data: {"done": true}\n\n
```
