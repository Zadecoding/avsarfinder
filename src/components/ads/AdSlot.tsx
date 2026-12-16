"use client";

import React, { useEffect } from "react";
import type { AdSenseConfig } from "@/types/domain";

type PlacementKey = keyof AdSenseConfig["placements"];

interface AdSlotProps {
  placement: PlacementKey;
  config: AdSenseConfig;
  className?: string;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * Policy-compliant Google AdSense slot.
 * Never renders fabricated publisher IDs and is never placed inside
 * qualification forms or eligibility breakdown blocks.
 */
export function AdSlot({ placement, config, className = "" }: AdSlotProps) {
  const slotConfig = config.placements[placement];
  const publisherId =
    config.publisherId || process.env.NEXT_PUBLIC_ADSENSE_PUBLISHER_ID || "";
  const isReady =
    config.enabled &&
    Boolean(publisherId) &&
    publisherId.startsWith("ca-pub-") &&
    slotConfig?.enabled &&
    Boolean(slotConfig.slotId);

  useEffect(() => {
    if (!isReady) return;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // AdSense script not loaded or blocked
    }
  }, [isReady]);

  if (!isReady) {
    return null;
  }

  return (
    <aside
      aria-label="Advertisement"
      className={`rounded-xl border border-slate-200 bg-white p-3 text-center ${className}`}
    >
      <p className="mb-1 text-[10px] font-medium uppercase tracking-widest text-slate-400">
        Advertisement
      </p>
      <div className="min-h-[90px] w-full overflow-hidden">
        <ins
          className="adsbygoogle block"
          style={{ display: "block" }}
          data-ad-client={publisherId}
          data-ad-slot={slotConfig.slotId}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}
