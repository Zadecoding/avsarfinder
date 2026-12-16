"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

const INTRO_STORAGE_KEY = "avsar_intro_seen";

function subscribeNoop() {
  return () => {};
}

function getIntroSeenSnapshot() {
  try {
    return window.sessionStorage.getItem(INTRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getIntroSeenServerSnapshot() {
  return false;
}

/**
 * Reap-inspired landing intro sequence:
 * Plays a snappy 1.25s reveal on first landing in a session,
 * and skips immediately on subsequent visits within the session.
 */
export function LandingIntro() {
  const prefersReducedMotion = useReducedMotion();
  const alreadySeen = useSyncExternalStore(
    subscribeNoop,
    getIntroSeenSnapshot,
    getIntroSeenServerSnapshot
  );
  const [phase, setPhase] = useState<"star" | "logo" | "glide" | "done">("star");

  useEffect(() => {
    if (prefersReducedMotion || alreadySeen) return;

    const t1 = window.setTimeout(() => setPhase("logo"), 340);
    const t2 = window.setTimeout(() => setPhase("glide"), 880);
    const t3 = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
      } catch {
        // ignore
      }
      setPhase("done");
    }, 1260);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [prefersReducedMotion, alreadySeen]);

  const showIntro = !prefersReducedMotion && !alreadySeen && phase !== "done";

  function handleSkip() {
    try {
      window.sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
    } catch {
      // ignore
    }
    setPhase("done");
  }

  return (
    <AnimatePresence>
      {showIntro && (
        <motion.div
          aria-hidden="true"
          onClick={handleSkip}
          initial={{ opacity: 1 }}
          animate={
            phase === "glide"
              ? { opacity: 0, transition: { duration: 0.38, delay: 0.08, ease: [0.22, 1, 0.36, 1] } }
              : { opacity: 1 }
          }
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center overflow-hidden bg-[#08172e]"
        >
          <div className="reap-edge-grid pointer-events-none absolute inset-0 opacity-45" />

          <motion.div
            animate={{ scale: [0.95, 1.08, 1], opacity: [0.28, 0.45, 0.32] }}
            transition={{ duration: 1.2, ease: "easeInOut" }}
            className="pointer-events-none absolute h-72 w-72 rounded-full bg-blue-500/20 blur-3xl sm:h-80 sm:w-80"
          />

          <motion.div
            initial={{ scale: 0.9, y: 0, opacity: 0 }}
            animate={
              phase === "star"
                ? { scale: 1, y: 0, opacity: 1 }
                : phase === "logo"
                  ? { scale: 1.03, y: 0, opacity: 1 }
                  : { scale: 0.5, y: "-42vh", opacity: 0 }
            }
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex flex-col items-center justify-center px-6"
          >
            <motion.div
              initial={{ scale: 0, rotate: -35, opacity: 1 }}
              animate={
                phase === "star"
                  ? { scale: [0, 1.25, 1], rotate: 0, opacity: 1 }
                  : { scale: 0.65, y: -32, opacity: 0 }
              }
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="absolute flex items-center justify-center"
            >
              <svg
                width="54"
                height="54"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="drop-shadow-[0_0_24px_rgba(56,189,248,0.65)]"
              >
                <path
                  d="M32 4C34.5 21 43 29.5 60 32C43 34.5 34.5 43 32 60C29.5 43 21 34.5 4 32C21 29.5 29.5 21 32 4Z"
                  fill="#2997ff"
                />
              </svg>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 14, scale: 0.94 }}
              animate={
                phase === "star"
                  ? { opacity: 0, x: 14, scale: 0.94 }
                  : { opacity: 1, x: 0, scale: 1 }
              }
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-white.png"
                alt=""
                className="h-10 w-auto select-none object-contain drop-shadow-[0_8px_28px_rgba(37,99,235,0.35)] sm:h-16"
              />
              <motion.span
                initial={{ opacity: 0, y: 6 }}
                animate={phase === "logo" ? { opacity: 0.85, y: 0 } : { opacity: 0, y: 6 }}
                transition={{ duration: 0.25, delay: 0.08 }}
                className="mt-2.5 text-center text-[11px] font-medium tracking-[0.16em] text-sky-200/90 uppercase sm:text-xs"
              >
                Find the best avsar for you
              </motion.span>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
