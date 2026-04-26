/**
 * layout.tsx — Root Layout (Server Component)
 * --------------------------------------------
 * Wraps every page. Renders:
 * - <head> metadata (title, description)
 * - Sticky navigation header with logo + nav links
 * - Page content via {children}
 * - Footer
 *
 * Server Component: no "use client" needed — purely static HTML.
 * Interview explanation:
 * "Next.js App Router layouts are React Server Components by default.
 * Since the nav is static HTML with no interactivity, there's no reason
 * to ship client-side JavaScript for it. This improves page load time."
 */

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Shield, Search, MessageCircle, Home } from "lucide-react";
import "./globals.css";

// ── Web fonts loaded via next/font (zero layout shift, self-hosted) ────────────
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// ── Page metadata (appears in browser tab + search engines) ───────────────────
export const metadata: Metadata = {
  title: "Great Eastern Insurance Help Center",
  description:
    "AI-powered customer support portal for Great Eastern Insurance. Get instant answers to your insurance questions.",
};

// ── Navigation links ───────────────────────────────────────────────────────────
const NAV_LINKS = [
  { href: "/",       label: "Home",   Icon: Home          },
  { href: "/search", label: "Search", Icon: Search        },
  { href: "/chat",   label: "Ask AI", Icon: MessageCircle },
] as const;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-surface">

        {/* ── Sticky top navigation ───────────────────────────────────────── */}
        <header className="sticky top-0 z-50 bg-brand shadow-md">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">

              {/* Logo + Brand name */}
              <Link href="/" className="flex items-center gap-3 group">
                <div className="w-9 h-9 bg-white/20 rounded-lg flex items-center justify-center group-hover:bg-white/30 transition-colors">
                  <Shield className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-white font-bold text-sm leading-tight">
                    Great Eastern
                  </div>
                  <div className="text-white/70 text-xs leading-tight">
                    Insurance Help Center
                  </div>
                </div>
              </Link>

              {/* Navigation links */}
              <nav className="flex items-center gap-1">
                {NAV_LINKS.map(({ href, label, Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-all text-sm font-medium"
                  >
                    <Icon className="w-4 h-4" />
                    <span className="hidden sm:inline">{label}</span>
                  </Link>
                ))}
              </nav>

            </div>
          </div>
        </header>

        {/* ── Page content ────────────────────────────────────────────────── */}
        <main className="flex-1">
          {children}
        </main>

        {/* ── Footer ──────────────────────────────────────────────────────── */}
        <footer className="bg-white border-t border-slate-200 mt-auto">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-500 text-sm">
                <Shield className="w-4 h-4 text-brand" />
                <span>© 2025 Great Eastern Insurance. All rights reserved.</span>
              </div>
              <div className="text-slate-400 text-xs">
                Powered by Groq · LangGraph · FastEmbed · Next.js
              </div>
            </div>
          </div>
        </footer>

      </body>
    </html>
  );
}
