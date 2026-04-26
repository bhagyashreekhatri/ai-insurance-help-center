/**
 * chat/page.tsx — AI Chat Page (Client Component)
 * -------------------------------------------------
 * The centrepiece of the project — an AI chat interface that:
 *
 * 1. Accepts a user message
 * 2. Sends it to POST /api/chat with full conversation history
 * 3. Streams the response token-by-token via SSE
 * 4. Displays each token as it arrives (real-time "typing" effect)
 * 5. Maintains full conversation history for follow-up questions
 *
 * Key implementation details:
 * - "isStreaming" flag prevents sending another message mid-stream
 * - Auto-scroll: scrolls to bottom on each new token
 * - Conversation history passed to backend on every message
 *   so the AI can answer follow-up questions in context
 * - Pre-populated from URL ?q=... (from search page "Ask AI" button)
 * - Loading dots animation while waiting for first token
 *
 * Interview explanation:
 * "The chat component uses the Fetch Streaming API to read SSE chunks
 * incrementally. I maintain a messages array in React state. While
 * streaming, I update the last AI message in-place on each token —
 * this gives the typing effect without re-mounting the component.
 * The conversation history is included in every API call so Groq
 * and LangGraph can answer follow-up questions correctly."
 */

"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  Suspense,
} from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Send,
  Loader2,
  Bot,
  User,
  RotateCcw,
  MessageCircle,
  Shield,
  AlertCircle,
  ChevronRight,
} from "lucide-react";
import { streamChat, type ChatMessage } from "@/lib/api";

// ── Suggested starter questions ────────────────────────────────────────────────
const SUGGESTED_QUESTIONS = [
  "How do I submit a car accident claim?",
  "What does deductible mean in my policy?",
  "Am I covered if my luggage is lost during travel?",
  "How long does a claim take to process?",
  "What is the difference between term and whole life insurance?",
  "Can I use Medisave for my insurance premiums?",
];

// ── Message bubble component ───────────────────────────────────────────────────
function MessageBubble({
  message,
  isStreaming,
}: {
  message: ChatMessage;
  isStreaming?: boolean;
}) {
  const isUser = message.role === "user";

  return (
    <div className={`flex items-start gap-3 ${isUser ? "flex-row-reverse" : ""}`}>

      {/* Avatar */}
      <div
        className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${
          isUser
            ? "bg-brand text-white"
            : "bg-white border-2 border-brand/20 text-brand"
        }`}
      >
        {isUser ? (
          <User className="w-4 h-4" />
        ) : (
          <Bot className="w-4 h-4" />
        )}
      </div>

      {/* Bubble */}
      <div
        className={`max-w-[80%] sm:max-w-[70%] rounded-2xl px-4 py-3 shadow-sm ${
          isUser
            ? "bg-brand text-white rounded-tr-sm"
            : "bg-white border border-slate-200 text-slate-800 rounded-tl-sm"
        }`}
      >
        {isUser ? (
          <p className="text-sm leading-relaxed">{message.content}</p>
        ) : (
          <>
            {/* Typing dots when AI message is empty (waiting for first token) */}
            {message.content === "" && isStreaming ? (
              <div className="flex items-center gap-1 py-1">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
            ) : (
              <div
                className="text-sm leading-relaxed ai-message-content"
                // We render plain text — the backend returns markdown-like text
                // Split on newlines to preserve paragraph breaks
              >
                {message.content.split("\n").map((line, i) => (
                  <span key={i}>
                    {line}
                    {i < message.content.split("\n").length - 1 && <br />}
                  </span>
                ))}
                {/* Streaming cursor */}
                {isStreaming && (
                  <span className="inline-block w-0.5 h-4 bg-brand/60 ml-0.5 animate-pulse align-middle" />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── Empty state with suggested questions ──────────────────────────────────────
function EmptyState({ onSelect }: { onSelect: (q: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-4">
      <div className="w-16 h-16 bg-brand-pale rounded-2xl flex items-center justify-center mb-4">
        <Shield className="w-8 h-8 text-brand" />
      </div>
      <h2 className="text-xl font-bold text-slate-800 mb-2">
        Great Eastern AI Assistant
      </h2>
      <p className="text-slate-500 text-sm mb-8 max-w-sm">
        Ask any insurance question. I&apos;ll search our knowledge base and give you
        a grounded, accurate answer.
      </p>

      {/* Suggested questions grid */}
      <div className="grid sm:grid-cols-2 gap-2 w-full max-w-lg">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => onSelect(q)}
            className="flex items-start gap-2 bg-white hover:bg-brand-pale border border-slate-200 hover:border-brand/30 rounded-xl p-3 text-left transition-all group"
          >
            <MessageCircle className="w-4 h-4 text-brand flex-shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
            <span className="text-slate-700 text-xs leading-snug group-hover:text-brand transition-colors">
              {q}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Main chat page ─────────────────────────────────────────────────────────────
function ChatPageContent() {
  const searchParams = useSearchParams();
  const prefilledQuestion = searchParams.get("q") ?? "";

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(prefilledQuestion);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // ── Auto-scroll to bottom whenever messages change ──────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Auto-focus input on mount ────────────────────────────────────────────────
  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  // ── Auto-resize textarea as user types ──────────────────────────────────────
  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setInput(e.target.value);
      // Reset height then set to scrollHeight so it grows naturally
      e.target.style.height = "auto";
      e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
    },
    []
  );

  // ── Send a message ───────────────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isStreaming) return;

      setError(null);
      setInput("");
      // Reset textarea height
      if (textareaRef.current) textareaRef.current.style.height = "auto";

      // Append user message immediately
      const userMessage: ChatMessage = { role: "user", content: trimmed };
      const newMessages: ChatMessage[] = [...messages, userMessage];
      setMessages(newMessages);
      setIsStreaming(true);

      // Add empty AI message placeholder — we'll fill it as tokens arrive
      const aiPlaceholder: ChatMessage = { role: "assistant", content: "" };
      setMessages((prev) => [...prev, aiPlaceholder]);

      try {
        // Build history = all messages BEFORE this one (for context)
        const history = newMessages.slice(0, -1).map((m) => ({
          role: m.role,
          content: m.content,
        }));

        // Stream tokens from the backend
        for await (const chunk of streamChat(trimmed, history)) {
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            // Append chunk to the last (AI) message
            updated[updated.length - 1] = {
              ...last,
              content: last.content + chunk,
            };
            return updated;
          });
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unknown error occurred";
        setError(`Failed to get a response: ${message}`);
        // Remove the empty AI placeholder on error
        setMessages((prev) => prev.filter((_, i) => i !== prev.length - 1));
      } finally {
        setIsStreaming(false);
        // Re-focus input
        setTimeout(() => textareaRef.current?.focus(), 50);
      }
    },
    [isStreaming, messages]
  );

  // ── Handle Enter key (Shift+Enter for newline) ───────────────────────────────
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage(input);
      }
    },
    [input, sendMessage]
  );

  // ── Clear conversation ───────────────────────────────────────────────────────
  const clearConversation = useCallback(() => {
    setMessages([]);
    setError(null);
    setInput("");
    setTimeout(() => textareaRef.current?.focus(), 50);
  }, []);

  const hasMessages = messages.length > 0;

  return (
    <div className="flex flex-col h-[calc(100vh-64px-73px)]"> {/* full height minus header+footer */}

      {/* ── Chat toolbar ────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-white border-b border-slate-200">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
          <span className="text-sm font-medium text-slate-700">AI Assistant</span>
          <span className="text-xs text-slate-400 hidden sm:inline">
            · Groq llama3-70b · RAG grounded
          </span>
        </div>
        <div className="flex items-center gap-2">
          {hasMessages && (
            <button
              onClick={clearConversation}
              className="flex items-center gap-1.5 text-slate-500 hover:text-slate-700 text-xs px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Chat
            </button>
          )}
          <Link
            href="/search"
            className="flex items-center gap-1.5 text-brand hover:text-brand-dark text-xs px-3 py-1.5 rounded-lg hover:bg-brand-pale transition-colors font-medium"
          >
            Browse FAQs
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* ── Messages area ───────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">

          {!hasMessages ? (
            <EmptyState onSelect={(q) => sendMessage(q)} />
          ) : (
            <div className="space-y-6">
              {messages.map((msg, index) => (
                <MessageBubble
                  key={index}
                  message={msg}
                  isStreaming={
                    isStreaming &&
                    index === messages.length - 1 &&
                    msg.role === "assistant"
                  }
                />
              ))}
            </div>
          )}

          {/* Error banner */}
          {error && (
            <div className="mt-4 flex items-start gap-3 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          {/* Scroll anchor */}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* ── Input area ──────────────────────────────────────────────────────── */}
      <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-4">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-end gap-3 bg-white border-2 border-slate-200 focus-within:border-brand rounded-2xl px-4 py-3 transition-colors shadow-sm">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder="Ask an insurance question... (Enter to send, Shift+Enter for newline)"
              rows={1}
              disabled={isStreaming}
              className="flex-1 resize-none outline-none text-slate-800 placeholder-slate-400 text-sm leading-relaxed disabled:opacity-50 bg-transparent"
              style={{ maxHeight: "120px" }}
            />
            <button
              onClick={() => sendMessage(input)}
              disabled={!input.trim() || isStreaming}
              className="w-9 h-9 bg-brand hover:bg-brand-dark disabled:bg-slate-200 disabled:cursor-not-allowed text-white rounded-xl flex items-center justify-center transition-colors flex-shrink-0"
            >
              {isStreaming ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
          <p className="text-center text-xs text-slate-400 mt-2">
            AI answers are grounded in Great Eastern&apos;s FAQ knowledge base.
            For urgent matters, call{" "}
            <a href="tel:18002482000" className="text-brand hover:underline">
              1800-248-2000
            </a>
            .
          </p>
        </div>
      </div>

    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 text-brand animate-spin" />
        </div>
      }
    >
      <ChatPageContent />
    </Suspense>
  );
}
