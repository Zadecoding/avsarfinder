"use client";

import React, { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Search } from "lucide-react";

function subscribeNoop() {
  return () => {};
}

function getIntroSeen() {
  try {
    return window.sessionStorage.getItem("avsar_intro_seen") === "1";
  } catch {
    return false;
  }
}

export function HeroSearch() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const introSeen = useSyncExternalStore(subscribeNoop, getIntroSeen, () => false);
  const [query, setQuery] = useState("");
  const baseDelay = prefersReducedMotion || introSeen ? 0 : 0.82;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const target = query.trim()
      ? `/discover?q=${encodeURIComponent(query.trim())}`
      : "/discover";
    router.push(target);
  }

  return (
    <section className="navy-gradient relative overflow-hidden py-12 pb-16 text-white sm:py-22 sm:pb-24">
      <div className="hero-grid-pattern pointer-events-none absolute inset-0 opacity-60" />
      <div className="reap-edge-grid pointer-events-none absolute inset-0 opacity-55" />

      {/* Subtle animated ambient orbs */}
      <motion.div
        aria-hidden
        animate={{ scale: [1, 1.09, 1], opacity: [0.28, 0.45, 0.28] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-blue-500/20 blur-3xl"
      />
      <motion.div
        aria-hidden
        animate={{ scale: [1, 1.12, 1], opacity: [0.22, 0.36, 0.22] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 1 }}
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-sky-400/20 blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, delay: baseDelay, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/15 px-4 py-1.5 text-xs font-semibold tracking-wide text-blue-200 backdrop-blur-sm"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M32 4C34.5 21 43 29.5 60 32C43 34.5 34.5 43 32 60C29.5 43 21 34.5 4 32C21 29.5 29.5 21 32 4Z"
                fill="#38bdf8"
              />
            </svg>
            <span>Find the best avsar for you</span>
          </motion.div>

          <h1 className="font-display mt-4 text-2xl font-extrabold tracking-tight text-white sm:mt-5 sm:text-5xl lg:text-6xl">
            <span className="inline-flex flex-wrap items-baseline justify-center gap-x-[0.28em] gap-y-1">
              {["Discover", "Verified"].map((word, idx) => (
                <span key={word} className="inline-block overflow-hidden py-0.5">
                  <motion.span
                    className="inline-block"
                    initial={
                      prefersReducedMotion
                        ? false
                        : { opacity: 0, y: "100%", filter: "blur(8px)" }
                    }
                    animate={{ opacity: 1, y: "0%", filter: "blur(0px)" }}
                    transition={{
                      duration: 0.52,
                      delay: baseDelay + 0.06 + idx * 0.08,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    {word}
                  </motion.span>
                </span>
              ))}

              <span className="relative inline-flex flex-wrap justify-center gap-x-[0.28em]">
                {["Government", "Avsars"].map((word, idx) => (
                  <span key={word} className="inline-block overflow-hidden py-0.5">
                    <motion.span
                      className={`inline-block bg-clip-text text-transparent ${
                        prefersReducedMotion
                          ? "bg-gradient-to-r from-sky-300 via-blue-200 to-indigo-200"
                          : "hero-gradient-animate"
                      }`}
                      initial={
                        prefersReducedMotion
                          ? false
                          : { opacity: 0, y: "100%", filter: "blur(8px)" }
                      }
                      animate={{ opacity: 1, y: "0%", filter: "blur(0px)" }}
                      transition={{
                        duration: 0.55,
                        delay: baseDelay + 0.22 + idx * 0.09,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                    >
                      {word}
                    </motion.span>
                  </span>
                ))}
                <motion.span
                  aria-hidden="true"
                  initial={prefersReducedMotion ? false : { scaleX: 0, opacity: 0 }}
                  animate={{ scaleX: 1, opacity: 0.9 }}
                  transition={{
                    duration: 0.6,
                    delay: baseDelay + 0.42,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{ originX: 0 }}
                  className="pointer-events-none absolute -bottom-1 left-0 right-0 h-[3px] rounded-full bg-gradient-to-r from-sky-400/0 via-sky-300 to-blue-400/0"
                />
              </span>
            </span>
          </h1>

          <motion.form
            onSubmit={handleSubmit}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.55, delay: baseDelay + 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="mt-8"
          >
            <div className="flex flex-col gap-2 rounded-2xl bg-white/95 p-2 shadow-[0_24px_50px_-12px_rgba(6,16,32,0.55)] ring-1 ring-white/40 backdrop-blur-md transition focus-within:ring-2 focus-within:ring-sky-400 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search govt jobs, scholarships, schemes, state..."
                  aria-label="Search government opportunities"
                  className="w-full rounded-xl bg-transparent py-3.5 pl-12 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-base"
                />
              </div>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-3.5 text-sm font-semibold text-white shadow-md transition hover:from-blue-500 hover:to-blue-600"
              >
                Search
                <ArrowRight className="h-4 w-4" />
              </motion.button>
            </div>
          </motion.form>
        </div>
      </div>
    </section>
  );
}
