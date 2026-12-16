"use client";

import React, { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  Compass,
  FileText,
  GraduationCap,
  Landmark,
  Search,
} from "lucide-react";

const FLOATING_HERO_ICONS = [
  {
    id: "books-left",
    Icon: BookOpen,
    position: "left-[5%] top-[14%] sm:left-[7%] sm:top-[18%]",
    size: "h-11 w-11 sm:h-14 sm:w-14",
    iconSize: "h-5 w-5 sm:h-7 sm:w-7",
    color: "text-sky-300 border-sky-300/25 bg-sky-400/10",
    bounceHeight: 26,
    duration: 2.6,
    delay: 0.1,
    rotate: [-6, 4, -6],
    mobileVisible: true,
  },
  {
    id: "grad-top-right",
    Icon: GraduationCap,
    position: "right-[6%] top-[12%] sm:right-[9%] sm:top-[16%]",
    size: "h-11 w-11 sm:h-14 sm:w-14",
    iconSize: "h-5 w-5 sm:h-7 sm:w-7",
    color: "text-blue-200 border-blue-300/25 bg-blue-400/10",
    bounceHeight: 24,
    duration: 2.9,
    delay: 0.45,
    rotate: [6, -5, 6],
    mobileVisible: true,
  },
  {
    id: "briefcase-mid-left",
    Icon: Briefcase,
    position: "hidden sm:flex left-[13%] top-[54%] lg:left-[15%]",
    size: "h-12 w-12 lg:h-13 lg:w-13",
    iconSize: "h-6 w-6",
    color: "text-indigo-200 border-indigo-300/25 bg-indigo-400/10",
    bounceHeight: 22,
    duration: 2.4,
    delay: 0.75,
    rotate: [-4, 6, -4],
    mobileVisible: false,
  },
  {
    id: "landmark-mid-right",
    Icon: Landmark,
    position: "hidden sm:flex right-[12%] top-[52%] lg:right-[15%]",
    size: "h-12 w-12 lg:h-13 lg:w-13",
    iconSize: "h-6 w-6",
    color: "text-cyan-200 border-cyan-300/25 bg-cyan-400/10",
    bounceHeight: 25,
    duration: 2.75,
    delay: 0.3,
    rotate: [5, -4, 5],
    mobileVisible: false,
  },
  {
    id: "award-bottom-left",
    Icon: Award,
    position: "hidden md:flex left-[6%] bottom-[18%] lg:left-[9%]",
    size: "h-11 w-11",
    iconSize: "h-5 w-5",
    color: "text-amber-200 border-amber-300/20 bg-amber-400/10",
    bounceHeight: 20,
    duration: 2.55,
    delay: 0.9,
    rotate: [-8, 5, -8],
    mobileVisible: false,
  },
  {
    id: "notice-bottom-right",
    Icon: FileText,
    position: "hidden md:flex right-[6%] bottom-[16%] lg:right-[9%]",
    size: "h-11 w-11",
    iconSize: "h-5 w-5",
    color: "text-emerald-200 border-emerald-300/20 bg-emerald-400/10",
    bounceHeight: 22,
    duration: 2.85,
    delay: 0.6,
    rotate: [6, -6, 6],
    mobileVisible: false,
  },
  {
    id: "compass-top-mid-left",
    Icon: Compass,
    position: "hidden lg:flex left-[22%] top-[14%]",
    size: "h-10 w-10",
    iconSize: "h-5 w-5",
    color: "text-sky-200 border-sky-300/20 bg-sky-400/10",
    bounceHeight: 18,
    duration: 2.3,
    delay: 1.1,
    rotate: [-10, 10, -10],
    mobileVisible: false,
  },
  {
    id: "books-top-mid-right",
    Icon: BookOpen,
    position: "hidden lg:flex right-[22%] top-[16%]",
    size: "h-10 w-10",
    iconSize: "h-5 w-5",
    color: "text-blue-200 border-blue-300/20 bg-blue-400/10",
    bounceHeight: 19,
    duration: 2.5,
    delay: 0.2,
    rotate: [8, -6, 8],
    mobileVisible: false,
  },
];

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

      {/* Bouncing website-themed icons (books, graduation, jobs, schemes, awards) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {FLOATING_HERO_ICONS.map((item) => {
          const { Icon } = item;
          return (
            <motion.div
              key={item.id}
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: item.mobileVisible ? 0.85 : 0.9, scale: 1 }}
              transition={{ duration: 0.5, delay: baseDelay + item.delay * 0.2 }}
              className={`absolute ${item.position} flex flex-col items-center`}
            >
              <motion.div
                animate={
                  prefersReducedMotion
                    ? undefined
                    : {
                        y: [0, item.bounceHeight, -4, item.bounceHeight * 0.45, 0],
                        scaleY: [1, 0.86, 1.07, 0.94, 1],
                        scaleX: [1, 1.1, 0.95, 1.04, 1],
                        rotate: item.rotate,
                      }
                }
                transition={{
                  duration: item.duration,
                  repeat: Infinity,
                  repeatDelay: 0.15,
                  delay: item.delay,
                  times: [0, 0.38, 0.62, 0.8, 1],
                  ease: [
                    [0.5, 0, 0.75, 0],
                    [0.2, 0.8, 0.3, 1],
                    [0.5, 0, 0.75, 0],
                    [0.25, 0.8, 0.35, 1],
                  ],
                }}
                className={`flex items-center justify-center rounded-2xl border shadow-[0_10px_28px_-8px_rgba(56,189,248,0.35)] backdrop-blur-sm ${item.size} ${item.color}`}
              >
                <Icon className={item.iconSize} />
              </motion.div>

              {/* Soft shadow pulse underneath reacting to the ball bounce */}
              <motion.span
                animate={
                  prefersReducedMotion
                    ? undefined
                    : {
                        scaleX: [0.65, 1.15, 0.6, 0.95, 0.65],
                        opacity: [0.22, 0.5, 0.18, 0.38, 0.22],
                      }
                }
                transition={{
                  duration: item.duration,
                  repeat: Infinity,
                  repeatDelay: 0.15,
                  delay: item.delay,
                  times: [0, 0.38, 0.62, 0.8, 1],
                }}
                className="mt-2 h-1.5 w-7 rounded-full bg-sky-300/30 blur-[2px]"
              />
            </motion.div>
          );
        })}
      </div>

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
