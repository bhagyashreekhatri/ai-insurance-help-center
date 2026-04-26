/**
 * search/page.tsx — Search Page (Client Component)
 * --------------------------------------------------
 * Lets users search FAQ articles by keyword.
 *
 * Features:
 * - URL-driven search: ?q=... and ?category=... query params
 *   (so users can share or bookmark searches)
 * - Debounced input: waits 350ms after typing before calling API
 *   (prevents a request on every keystroke)
 * - Expandable FAQ accordion: click to reveal full answer
 * - "Ask AI" button on each result → opens chat with that question
 * - Category filter chips
 * - Empty state + error state + loading skeleton
 *
 * Interview explanation:
 * "I debounce the search input with a custom useDebounce hook.
 * This reduces API calls from ~20 per query typed to 1.
 * The search state lives in the URL (query params), so refreshing
 * the page preserves the search. This is standard practice for
 * search pages and makes the experience feel professional."
 */

"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Search,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  X,
  AlertCircle,
  Loader2,
  FileQuestion,
  Tag,
  ExternalLink,
} from "lucide-react";
import { searchFAQs, getFAQs, type FAQ } from "@/lib/api";

// ── Custom debounce hook ───────────────────────────────────────────────────────
function useDebounce<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

// ── Single FAQ accordion item ──────────────────────────────────────────────────
function FAQItem({ faq }: { faq: FAQ }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden hover:border-brand/40 transition-colors">

      {/* Question row (always visible, click to toggle) */}
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-start gap-4 p-4 text-left group"
      >
        <div className="w-8 h-8 bg-brand-pale rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 group-hover:bg-brand/10 transition-colors">
          <FileQuestion className="w-4 h-4 text-brand" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-slate-800 font-medium text-sm sm:text-base leading-snug group-hover:text-brand transition-colors">
            {faq.question}
          </p>
          <span className="inline-block mt-1 text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
            {faq.category}
          </span>
        </div>
        <div className="flex-shrink-0 mt-1 text-slate-400 group-hover:text-brand transition-colors">
          {open ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
        </div>
      </button>

      {/* Answer panel (revealed on click) */}
      {open && (
        <div className="border-t border-slate-100 bg-slate-50">
          <div className="p-4 pl-16">
            <p className="text-slate-700 text-sm leading-relaxed whitespace-pre-wrap">
              {faq.answer}
            </p>

            {/* Tags */}
            {faq.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                <Tag className="w-3.5 h-3.5 text-slate-400 mt-0.5" />
                {faq.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs bg-white border border-slate-200 text-slate-500 px-2 py-0.5 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-3 mt-4">
              <Link
                href={`/chat?q=${encodeURIComponent(faq.question)}`}
                className="inline-flex items-center gap-1.5 text-brand hover:text-brand-dark font-medium text-xs bg-brand-pale hover:bg-brand/10 px-3 py-1.5 rounded-lg transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Ask AI about this
              </Link>
              {faq.source_url && (
                <a
                  href={faq.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-600 text-xs transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Source
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Skeleton loader ────────────────────────────────────────────────────────────
function FAQSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-start gap-4">
            <div className="w-8 h-8 bg-slate-200 rounded-lg animate-pulse flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 bg-slate-200 rounded animate-pulse w-4/5" />
              <div className="h-3 bg-slate-100 rounded animate-pulse w-1/4" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main search page (wrapped in Suspense because it reads searchParams) ───────
function SearchPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Initialise from URL query params
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [activeCategory, setActiveCategory] = useState(
    searchParams.get("category") ?? ""
  );
  const [results, setResults] = useState<FAQ[]>([]);
  const [allFAQs, setAllFAQs] = useState<FAQ[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Debounced version of query — triggers API call 350ms after user stops typing
  const debouncedQuery = useDebounce(query, 350);

  // Available categories (derived from allFAQs)
  const categories = Array.from(new Set(allFAQs.map((f) => f.category))).sort();

  // ── Load all FAQs on mount (for category browsing) ──────────────────────────
  useEffect(() => {
    getFAQs()
      .then((faqs) => {
        setAllFAQs(faqs);
        // If we arrived with ?category=... but no query, show that category
        if (!debouncedQuery && activeCategory) {
          setResults(faqs.filter((f) => f.category === activeCategory));
          setHasSearched(true);
        }
      })
      .catch(console.error);
    // Focus the search input when page loads
    inputRef.current?.focus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Search when debounced query or category changes ──────────────────────────
  useEffect(() => {
    async function doSearch() {
      setLoading(true);
      setError(null);
      try {
        if (debouncedQuery.trim()) {
          let data = await searchFAQs(debouncedQuery);
          // Apply category filter client-side on search results
          if (activeCategory) {
            data = data.filter((f) => f.category === activeCategory);
          }
          setResults(data);
          setHasSearched(true);
          // Sync URL
          const params = new URLSearchParams();
          params.set("q", debouncedQuery);
          if (activeCategory) params.set("category", activeCategory);
          router.replace(`/search?${params.toString()}`, { scroll: false });
        } else if (activeCategory) {
          // No query but category filter active → show all in that category
          setResults(allFAQs.filter((f) => f.category === activeCategory));
          setHasSearched(true);
          router.replace(`/search?category=${encodeURIComponent(activeCategory)}`, { scroll: false });
        } else {
          setResults([]);
          setHasSearched(false);
          router.replace("/search", { scroll: false });
        }
      } catch (err) {
        setError("Search failed. Is the backend running?");
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    doSearch();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, activeCategory]);

  const clearSearch = useCallback(() => {
    setQuery("");
    setActiveCategory("");
    inputRef.current?.focus();
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-800 mb-2">Search FAQs</h1>
        <p className="text-slate-500">
          Find answers across {allFAQs.length} insurance articles
        </p>
      </div>

      {/* ── Search input ──────────────────────────────────────────────────── */}
      <div className="relative mb-6">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by keyword — e.g. 'claim', 'deductible', 'travel'..."
          className="w-full pl-12 pr-12 py-3.5 bg-white border-2 border-slate-200 focus:border-brand rounded-xl outline-none text-slate-800 placeholder-slate-400 transition-colors text-sm sm:text-base shadow-sm"
        />
        {(query || activeCategory) && (
          <button
            onClick={clearSearch}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* ── Category filter chips ─────────────────────────────────────────── */}
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          <button
            onClick={() => setActiveCategory("")}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              !activeCategory
                ? "bg-brand text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:border-brand hover:text-brand"
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(activeCategory === cat ? "" : cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                activeCategory === cat
                  ? "bg-brand text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:border-brand hover:text-brand"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* ── Error ─────────────────────────────────────────────────────────── */}
      {error && (
        <div className="flex items-center gap-3 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 mb-6">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* ── Loading ───────────────────────────────────────────────────────── */}
      {loading && <FAQSkeleton />}

      {/* ── Results ───────────────────────────────────────────────────────── */}
      {!loading && hasSearched && (
        <>
          <div className="flex items-center justify-between mb-4">
            <p className="text-slate-500 text-sm">
              {results.length === 0
                ? "No results found"
                : `${results.length} result${results.length !== 1 ? "s" : ""} found`}
            </p>
            {results.length > 0 && (
              <Link
                href={`/chat?q=${encodeURIComponent(query || activeCategory)}`}
                className="inline-flex items-center gap-1.5 text-brand hover:text-brand-dark font-medium text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                Ask AI instead
              </Link>
            )}
          </div>

          {results.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
              <Search className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <h3 className="text-slate-600 font-semibold mb-2">No results found</h3>
              <p className="text-slate-400 text-sm mb-6">
                Try a different keyword or ask our AI assistant directly.
              </p>
              <Link
                href={`/chat?q=${encodeURIComponent(query)}`}
                className="inline-flex items-center gap-2 bg-brand hover:bg-brand-dark text-white font-semibold px-5 py-2.5 rounded-xl transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Ask AI: &quot;{query}&quot;
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((faq) => (
                <FAQItem key={faq.id} faq={faq} />
              ))}
            </div>
          )}
        </>
      )}

      {/* ── Initial state (no search yet) ────────────────────────────────── */}
      {!loading && !hasSearched && !error && (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <Search className="w-12 h-12 text-slate-300 mx-auto mb-4" />
          <h3 className="text-slate-600 font-semibold mb-2">Search our FAQ library</h3>
          <p className="text-slate-400 text-sm">
            Type a keyword above or select a category to get started.
          </p>
        </div>
      )}

    </div>
  );
}

// Suspense boundary required because useSearchParams() is used inside
export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 text-brand animate-spin" />
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}
