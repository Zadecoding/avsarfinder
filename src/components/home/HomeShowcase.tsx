"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Building2,
  Compass,
  Factory,
  FlaskConical,
  GraduationCap,
  Landmark,
  MapPin,
  Microscope,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Train,
  Users,
  Wrench,
} from "lucide-react";
import { INDIAN_STATES_AND_UTS } from "@/lib/constants/india";
import type { ExtensibleCategoryItem } from "@/lib/data/opportunities";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  briefcase: Briefcase,
  landmark: Landmark,
  graduation: GraduationCap,
  graduationcap: GraduationCap,
  wrench: Wrench,
  microscope: Microscope,
  award: Award,
  sparkles: Sparkles,
  compass: Compass,
  building2: Building2,
  factory: Factory,
  train: Train,
  stethoscope: Stethoscope,
  bookopen: BookOpen,
  badgecheck: BadgeCheck,
  shieldcheck: ShieldCheck,
  mappin: MapPin,
  users: Users,
  flaskconical: FlaskConical,
};

const ACCENT_MAP: Record<string, { bg: string; text: string; glow: string }> = {
  job: {
    bg: "bg-blue-50 group-hover:bg-blue-600",
    text: "text-blue-700 group-hover:text-white",
    glow: "hover:border-blue-300 hover:shadow-[0_16px_34px_-12px_rgba(37,99,235,0.22)]",
  },
  scheme: {
    bg: "bg-indigo-50 group-hover:bg-indigo-600",
    text: "text-indigo-700 group-hover:text-white",
    glow: "hover:border-indigo-300 hover:shadow-[0_16px_34px_-12px_rgba(79,70,229,0.22)]",
  },
  scholarship: {
    bg: "bg-sky-50 group-hover:bg-sky-600",
    text: "text-sky-700 group-hover:text-white",
    glow: "hover:border-sky-300 hover:shadow-[0_16px_34px_-12px_rgba(2,132,199,0.22)]",
  },
  apprenticeship: {
    bg: "bg-emerald-50 group-hover:bg-emerald-600",
    text: "text-emerald-700 group-hover:text-white",
    glow: "hover:border-emerald-300 hover:shadow-[0_16px_34px_-12px_rgba(5,150,105,0.22)]",
  },
  fellowship: {
    bg: "bg-violet-50 group-hover:bg-violet-600",
    text: "text-violet-700 group-hover:text-white",
    glow: "hover:border-violet-300 hover:shadow-[0_16px_34px_-12px_rgba(124,58,237,0.22)]",
  },
  admission: {
    bg: "bg-amber-50 group-hover:bg-amber-600",
    text: "text-amber-700 group-hover:text-white",
    glow: "hover:border-amber-300 hover:shadow-[0_16px_34px_-12px_rgba(217,119,6,0.22)]",
  },
  grant: {
    bg: "bg-cyan-50 group-hover:bg-cyan-600",
    text: "text-cyan-700 group-hover:text-white",
    glow: "hover:border-cyan-300 hover:shadow-[0_16px_34px_-12px_rgba(8,145,178,0.22)]",
  },
  training: {
    bg: "bg-teal-50 group-hover:bg-teal-600",
    text: "text-teal-700 group-hover:text-white",
    glow: "hover:border-teal-300 hover:shadow-[0_16px_34px_-12px_rgba(13,148,136,0.22)]",
  },
};

type RegionFilter = "all" | "national" | "state" | "ut";

const REGION_TABS: { id: RegionFilter; label: string }[] = [
  { id: "all", label: "All (37)" },
  { id: "national", label: "Central" },
  { id: "state", label: "States (28)" },
  { id: "ut", label: "Union Territories (8)" },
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

export function HomeShowcase({ categories }: { categories: ExtensibleCategoryItem[] }) {
  const prefersReducedMotion = useReducedMotion();
  const introSeen = useSyncExternalStore(subscribeNoop, getIntroSeen, () => false);
  const [regionFilter, setRegionFilter] = useState<RegionFilter>("all");
  const [regionSearch, setRegionSearch] = useState("");

  const filteredRegions = useMemo(() => {
    const q = regionSearch.trim().toLowerCase();
    return INDIAN_STATES_AND_UTS.filter((r) => {
      if (regionFilter !== "all" && r.type !== regionFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [regionFilter, regionSearch]);

  const entryDelay = prefersReducedMotion || introSeen ? 0 : 0.92;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      {/* Extensible Category Boxes */}
      <section aria-labelledby="categories-heading" className="-mt-8 relative z-10">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: entryDelay }}
          className="mb-4 flex items-center justify-between"
        >
          <h2
            id="categories-heading"
            className="font-display text-lg font-bold tracking-tight text-white/95 sm:text-xl"
          >
            Categories
          </h2>
          <Link
            href="/discover"
            className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-sky-200 backdrop-blur-sm transition hover:bg-white/20"
          >
            View all <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((cat, idx) => {
            const Icon = ICON_MAP[cat.iconKey.toLowerCase()] ?? Sparkles;
            const accent = ACCENT_MAP[cat.slug] ?? ACCENT_MAP.job;

            return (
              <motion.div
                key={cat.slug}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 22, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  duration: 0.45,
                  delay: entryDelay + idx * 0.05,
                  ease: [0.22, 1, 0.36, 1],
                }}
                whileHover={prefersReducedMotion ? undefined : { y: -5, scale: 1.015 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
              >
                <Link
                  href={cat.href}
                  className={`group flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_8px_24px_-12px_rgba(11,25,44,0.16)] transition-all duration-200 ${accent.glow}`}
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-all duration-200 group-hover:rotate-3 group-hover:scale-105 ${accent.bg} ${accent.text}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#0b192c] transition-colors group-hover:text-blue-700 sm:text-base">
                        {cat.name}
                      </h3>
                      <span className="text-[11px] font-medium text-slate-500">
                        {cat.groupName}
                      </span>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-600" />
                </Link>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* States & Union Territories */}
      <section aria-labelledby="states-heading" className="mt-10 sm:mt-14">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-3xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-8"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 sm:h-10 sm:w-10">
                <MapPin className="h-5 w-5" />
              </div>
              <h2
                id="states-heading"
                className="font-display text-lg font-bold tracking-tight text-[#0b192c] sm:text-2xl"
              >
                States &amp; Union Territories
              </h2>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={regionSearch}
                  onChange={(e) => setRegionSearch(e.target.value)}
                  placeholder="Filter state or UT..."
                  aria-label="Filter states and union territories"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none sm:py-1.5"
                />
              </div>

              <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:flex-wrap sm:overflow-visible">
                {REGION_TABS.map((tab) => {
                  const active = regionFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRegionFilter(tab.id)}
                      className={`relative shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:py-1 ${
                        active ? "text-[#0b192c]" : "text-slate-600 hover:text-[#0b192c]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="region-filter-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-white shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filteredRegions.map((reg, idx) => (
              <motion.div
                key={reg.code}
                layout
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-20px" }}
                transition={{
                  duration: 0.3,
                  delay: Math.min(idx * 0.015, 0.28),
                  ease: "easeOut",
                }}
                whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.01 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
              >
                <Link
                  href={`/states/${reg.slug}`}
                  className={`group flex items-center justify-between rounded-xl border px-3.5 py-2.5 transition-all ${
                    reg.type === "national"
                      ? "border-blue-200 bg-blue-50/70 hover:border-blue-400 hover:bg-blue-50"
                      : "border-slate-200/85 bg-slate-50/70 hover:border-blue-300 hover:bg-white hover:shadow-sm"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        reg.type === "national"
                          ? "bg-blue-600"
                          : reg.type === "ut"
                            ? "bg-sky-500"
                            : "bg-slate-400 group-hover:bg-blue-600"
                      }`}
                    />
                    <span className="truncate text-xs font-semibold text-[#0b192c] group-hover:text-blue-700 sm:text-sm">
                      {reg.name}
                    </span>
                  </div>
                  <span className="ml-2 shrink-0 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 ring-1 ring-slate-200/70 group-hover:text-blue-700 group-hover:ring-blue-200">
                    {reg.type === "national" ? "Central" : reg.type === "ut" ? "UT" : "State"}
                  </span>
                </Link>
              </motion.div>
            ))}
          </div>

          {filteredRegions.length === 0 && (
            <p className="py-8 text-center text-sm text-slate-500">
              No matching State or Union Territory.
            </p>
          )}
        </motion.div>
      </section>
    </div>
  );
}
