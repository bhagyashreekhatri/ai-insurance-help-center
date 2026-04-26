/**
 * api.ts — Centralised API Service Layer
 * ----------------------------------------
 * ALL calls to the FastAPI backend go through this file.
 *
 * WHY centralise?
 * - Single place to change BASE_URL (localhost → production)
 * - Type-safe request/response shapes
 * - Error handling in one place
 *
 * Interview explanation:
 * "I kept all API calls in lib/api.ts so every component imports from
 * the same place. If we move from localhost to a cloud URL, I change
 * one line — not 10 components."
 */

// ── Base URL ───────────────────────────────────────────────────────────────────
// Override with NEXT_PUBLIC_API_URL env var for production deployment
const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ── TypeScript Types ───────────────────────────────────────────────────────────

export interface FAQ {
  id: string;
  category: string;
  question: string;
  answer: string;
  tags: string[];
  source_url: string;
}

export interface Category {
  name: string;
  count: number;
  icon: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

// ── API Functions ──────────────────────────────────────────────────────────────

/**
 * Fetch all 10 FAQ categories with counts.
 * Used by the Home page to render category cards.
 */
export async function getCategories(): Promise<Category[]> {
  const res = await fetch(`${BASE_URL}/api/categories`);
  if (!res.ok) throw new Error(`Failed to fetch categories: ${res.status}`);
  const data = await res.json();
  return data.categories as Category[];
}

/**
 * Fetch FAQs, optionally filtered by category.
 * Used by the Home page (popular questions) and Search page.
 */
export async function getFAQs(category?: string): Promise<FAQ[]> {
  const url = category
    ? `${BASE_URL}/api/faqs?category=${encodeURIComponent(category)}`
    : `${BASE_URL}/api/faqs`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch FAQs: ${res.status}`);
  const data = await res.json();
  return data.faqs as FAQ[];
}

/**
 * Keyword search across FAQ questions, answers, and tags.
 * Returns matching FAQs. Empty string returns empty array.
 */
export async function searchFAQs(q: string): Promise<FAQ[]> {
  if (!q.trim()) return [];
  const res = await fetch(`${BASE_URL}/api/search?q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  const data = await res.json();
  return data.faqs as FAQ[];
}

/**
 * Stream an AI chat response using Server-Sent Events (SSE).
 *
 * This is an async generator — it yields text chunks one by one
 * as the LangGraph agent generates them via Groq.
 *
 * Interview explanation:
 * "I use the Fetch Streaming API (ReadableStream + TextDecoder) to read
 * SSE chunks incrementally. Each chunk is a JSON object: {content: "..."}.
 * I yield each piece of text so the component can append it to the message
 * in real-time — giving the user that 'typing' effect."
 *
 * @param message - The user's current message
 * @param history - Previous conversation messages for follow-up support
 */
export async function* streamChat(
  message: string,
  history: ChatMessage[]
): AsyncGenerator<string> {
  const response = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });

  if (!response.ok) {
    throw new Error(`Chat request failed: ${response.status}`);
  }

  if (!response.body) {
    throw new Error("No response body — streaming not supported");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    // Decode the binary chunk into text and add to buffer
    buffer += decoder.decode(value, { stream: true });

    // SSE messages are separated by "\n\n"
    // We may receive partial messages, so we buffer until we have a full one
    const parts = buffer.split("\n\n");

    // The last part may be incomplete — keep it in buffer
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data: ")) continue;

      const jsonStr = line.slice(6); // strip "data: " prefix
      try {
        const json = JSON.parse(jsonStr);
        if (json.done) return;          // signal: streaming complete
        if (json.error) throw new Error(json.error);
        if (json.content) yield json.content; // yield text token
      } catch {
        // Ignore malformed SSE chunks (rare, non-fatal)
      }
    }
  }
}
