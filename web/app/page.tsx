/**
 * page.tsx — Home Page (Client Component)
 * -----------------------------------------
 * The landing page of the insurance help center.
 *
 * Sections:
 * 1. Hero     — headline + quick-search bar + "Ask AI" CTA
 * 2. Stats    — 3 trust-building numbers
 * 3. Browse   — 10 category cards (fetched from /api/categories)
 * 4. Popular  — 6 popular questions (fetched from /api/faqs)
 *
 * "use client" because we use useState and useEffect for:
 * - Fetching categories + FAQs on mount
 * - Search input state (redirects to /search?q=...)
 * - Loading / error states
 *
 * Interview explanation:
 * "The Home page uses React hooks for data fetching. On mount it calls
 * two API endpoints in parallel using Promise.all — this halves the wait
 * time compared to sequential fetches. I show skeleton loaders while
 * data is in flight so the UI never feels frozen."
 */

"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Search,
  MessageCircle,
  FileText,
  BookOpen,
  Heart,
  Plane,
  Activity,
  Car,
  CreditCard,
  Home as HomeIcon,
  Settings,
  Info,
  ChevronRight,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { getCategories, getFAQs, type Category, type FAQ } from "@/lib/api";

// ── Category icon mapping (matches backend category_icons) ────────────────────
const CATEGORY_ICONS: Record<string, React.ElementType> = {
  "Claims":            FileText,
  "Policy Terms":      BookOpen,
  "Life Insurance":    Heart,
  "Travel Insurance":  Plane,
  "Health Insurance":  Activity,
  "Motor Insurance":   Car,
  "Billing":           CreditCard,
  "Home Insurance":    HomeIcon,
  "Policy Management": Settings,
  "General":           Info,
};

// ── Category colour accents ────────────────────────────────────────────────────
const CATEGORY_COLORS: Record<string, string> = {
  "Claims":            "bg-orange-50 text-orange-600 border-orange-100",
  "Policy Terms":      "bg-purple-50 text-purple-600 border-purple-100",
  "Life Insurance":    "bg-red-50    text-red-600    border-red-100",
  "Travel Insurance":  "bg-sky-50    text-sky-600    border-sky-100",
  "Health Insurance":  "bg-green-50  text-green-600  border-green-100",
  "Motor Insurance":   "bg-amber-50  text-amber-600  border-amber-100",
  "Billing":           "bg-teal-50   text-teal-600   border-teal-100",
  "Home Insurance":    "bg-indigo-50 text-indigo-600 border-indigo-100",
  "Policy Management": "bg-slate-50  text-slate-600  border-slate-200",
  "General":           "bg-rose-50   text-rose-600   border-rose-100",
};

// ── Skeleton loader component ─────────────────────────────────────────────────
function Skeleton({ className }: { className?: string }) {
  return (
    <div className={`animate-pulse bg-slate-200 rounded ${className ?? ""}`} />
  );
}

export default function HomePage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [popularFAQs, setPopularFAQs] = useState<FAQ[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ── Fetch data on mount ──────────────────────────────────────────────────────
  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        setError(null);

        // Fetch categories and FAQs in parallel — twice as fast as sequential
        const [cats, faqs] = await Promise.all([
          getCategories(),
          getFAQs(),          // returns all 45; we'll show first 6
        ]);

        setCategories(cats);
        setPopularFAQs(faqs.slice(0, 6));
      } catch (err) {
        setError("Unable to connect to the backend. Make sure the server is running on port 8000.");
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, []);

  // ── Handle quick-search submit ────────────────────────────────────────────────
  const handleSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (searchQuery.trim()) {
        router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      }
    },
    [searchQuery, router]
  );

  return (
    <div className="min-h-full">

      {/* ── Hero section ──────────────────────────────────────────────────── */}
      <section className="bg-brand text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 text-center">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight mb-4">
            How can we help you today?
          </h1>
          <p className="text-white/75 text-lg mb-10 max-w-xl mx-auto">
            Search our knowledge base or chat with our AI assistant for instant,
            accurate answers to your insurance questions.
          </p>

          {/* Quick search bar */}
          <form onSubmit={handleSearch} className="max-w-2xl mx-auto">
            <div className="flex gap-3 bg-white rounded-2xl p-2 shadow-xl">
              <div className="flex-1 flex items-center gap-3 pl-3">
                <Search className="w-5 h-5 text-slate-400 flex-shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search FAQs — e.g. 'how to file a claim'..."
                  className="flex-1 outline-none text-slate-800 text-sm sm:text-base bg-transparent placeholder-slate-400"
                />
              </div>
              <button
                type="submit"
                className="bg-brand hover:bg-brand-dark text-white font-semibold px-5 py-2.5 rounded-xl transition-colors text-sm sm:text-base flex-shrink-0"
              >
                Search
              </button>
            </div>
          </form>

          {/* CTA buttons */}
          <div className="flex items-center justify-center gap-4 mt-6">
            <Link
              href="/chat"
              className="inline-flex items-center gap-2 bg-white/15 hover:bg-white/25 text-white font-medium px-5 py-2.5 rounded-xl transition-colors text-sm"
            >
              <MessageCircle className="w-4 h-4" />
              Ask AI Assistant
            </Link>
            <Link
              href="/search"
              className="inline-flex items-center gap-2 text-white/75 hover:text-white font-medium text-sm transition-colors"
            >
              Browse all FAQs
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── Stats bar ─────────────────────────────────────────────────────── */}
      <section className="bg-brand-dark text-white">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="grid grid-cols-3 gap-4 text-center">
            {[
              { value: "45+",  label: "FAQ Articles"     },
              { value: "10",   label: "Topic Categories" },
              { value: "24/7", label: "AI Support"       },
            ].map(({ value, label }) => (
              <div key={label}>
                <div className="text-xl font-bold">{value}</div>
                <div className="text-white/60 text-xs">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">

        {/* ── Error banner ────────────────────────────────────────────────── */}
        {error && (
          <div className="mb-8 flex items-start gap-3 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4">
            <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <div>
              <p className="font-semibold text-sm">Backend not reachable</p>
              <p className="text-sm mt-0.5">{error}</p>
              <p className="text-xs mt-1 text-red-500">
                Run: <code className="bg-red-100 px-1 rounded">cd backend && source venv/bin/activate && uvicorn main:app --reload --port 8000</code>
              </p>
            </div>
          </div>
        )}

        {/* ── Browse by Category ───────────────────────────────────────────── */}
        <section className="mb-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-slate-800">Browse by Category</h2>
            <Link href="/search" className="text-brand hover:text-brand-dark text-sm font-medium flex items-center gap-1">
              View all <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {categories.map((cat) => {
                const Icon = CATEGORY_ICONS[cat.name] ?? Info;
                const colorClass = CATEGORY_COLORS[cat.name] ?? "bg-slate-50 text-slate-600 border-slate-200";
                return (
                  <Link
                    key={cat.name}
                    href={`/search?category=${encodeURIComponent(cat.name)}`}
                    className={`group flex flex-col items-center gap-2 p-4 rounded-xl border-2 ${colorClass} hover:shadow-md transition-all hover:-translate-y-0.5`}
                  >
                    <div className="w-10 h-10 rounded-lg bg-white/60 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="text-center">
                      <div className="text-xs font-semibold leading-tight">{cat.name}</div>
                      <div className="text-xs opacity-60 mt-0.5">{cat.count} articles</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* ── Popular Questions ────────────────────────────────────────────── */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-slate-800">Popular Questions</h2>
            <Link href="/search" className="text-brand hover:text-brand-dark text-sm font-medium flex items-center gap-1">
              All questions <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {loading ? (
            <div className="grid gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {popularFAQs.map((faq) => (
                <Link
                  key={faq.id}
                  href={`/chat?q=${encodeURIComponent(faq.question)}`}
                  className="group flex items-start gap-3 bg-white rounded-xl border border-slate-200 p-4 hover:border-brand hover:shadow-md transition-all"
                >
                  <div className="w-8 h-8 bg-brand-pale rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 group-hover:bg-brand/10 transition-colors">
                    <MessageCircle className="w-4 h-4 text-brand" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-700 text-sm font-medium leading-snug line-clamp-2 group-hover:text-brand transition-colors">
                      {faq.question}
                    </p>
                    <span className="text-xs text-slate-400 mt-1 inline-block">{faq.category}</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-brand flex-shrink-0 mt-1 transition-colors" />
                </Link>
              ))}
            </div>
          )}

          {/* Prompt to use AI for anything not found */}
          {!loading && !error && (
            <div className="mt-8 bg-brand-pale border border-brand/20 rounded-2xl p-6 text-center">
              <h3 className="text-brand font-bold text-lg mb-2">
                Can&apos;t find what you&apos;re looking for?
              </h3>
              <p className="text-slate-600 text-sm mb-4">
                Our AI assistant can answer any insurance question, grounded in our policy knowledge base.
              </p>
              <Link
                href="/chat"
                className="inline-flex items-center gap-2 bg-brand hover:bg-brand-dark text-white font-semibold px-6 py-3 rounded-xl transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Chat with AI Assistant
              </Link>
            </div>
          )}
        </section>

      </div>
    </div>
  );
}
