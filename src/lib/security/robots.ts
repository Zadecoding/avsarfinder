import { safeFetch } from "./url-validator";

interface RobotsRuleSet {
  disallow: string[];
  allow: string[];
  crawlDelaySeconds: number;
  fetchedAt: number;
}

const robotsCache = new Map<string, RobotsRuleSet>();
const hostLastAccess = new Map<string, number>();

const ROBOTS_TTL_MS = 60 * 60 * 1000; // 1 hour

export function parseRobotsTxt(raw: string, userAgentName = "avsarfinderbot"): Omit<RobotsRuleSet, "fetchedAt"> {
  const lines = raw.split(/\r?\n/);
  let currentGroupMatches = false;
  let specificAgentFound = false;

  const specificAllow: string[] = [];
  const specificDisallow: string[] = [];
  let specificDelay = 0;

  const wildcardAllow: string[] = [];
  const wildcardDisallow: string[] = [];
  let wildcardDelay = 0;
  let activeAgent: "specific" | "wildcard" | "other" = "other";

  for (const rawLine of lines) {
    const line = rawLine.split("#")[0].trim();
    if (!line) {
      currentGroupMatches = false;
      activeAgent = "other";
      continue;
    }

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (directive === "user-agent") {
      const ua = value.toLowerCase();
      if (ua.includes(userAgentName)) {
        activeAgent = "specific";
        specificAgentFound = true;
        currentGroupMatches = true;
      } else if (ua === "*") {
        activeAgent = "wildcard";
        currentGroupMatches = true;
      } else {
        if (!currentGroupMatches) activeAgent = "other";
      }
      continue;
    }

    if (activeAgent === "specific") {
      if (directive === "disallow" && value) specificDisallow.push(value);
      if (directive === "allow" && value) specificAllow.push(value);
      if (directive === "crawl-delay") {
        const d = Number(value);
        if (!Number.isNaN(d) && d > 0) specificDelay = d;
      }
    } else if (activeAgent === "wildcard") {
      if (directive === "disallow" && value) wildcardDisallow.push(value);
      if (directive === "allow" && value) wildcardAllow.push(value);
      if (directive === "crawl-delay") {
        const d = Number(value);
        if (!Number.isNaN(d) && d > 0) wildcardDelay = d;
      }
    }
  }

  if (specificAgentFound) {
    return {
      allow: specificAllow,
      disallow: specificDisallow,
      crawlDelaySeconds: specificDelay,
    };
  }

  return {
    allow: wildcardAllow,
    disallow: wildcardDisallow,
    crawlDelaySeconds: wildcardDelay,
  };
}

function pathMatchesPattern(pathname: string, pattern: string): boolean {
  if (!pattern) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const regex = new RegExp(`^${escaped}`);
  return regex.test(pathname);
}

export async function checkRobotsAllowed(targetUrl: string): Promise<{
  allowed: boolean;
  crawlDelayMs: number;
  reason?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return { allowed: false, crawlDelayMs: 0, reason: "Invalid URL" };
  }

  const origin = parsed.origin;
  const now = Date.now();
  let rules = robotsCache.get(origin);

  if (!rules || now - rules.fetchedAt > ROBOTS_TTL_MS) {
    const robotsUrl = `${origin}/robots.txt`;
    const res = await safeFetch(robotsUrl, { timeoutMs: 8000, maxBytes: 512 * 1024 });
    if (res.ok && res.text) {
      const parsedRules = parseRobotsTxt(res.text);
      rules = { ...parsedRules, fetchedAt: now };
    } else {
      // No robots.txt (404 etc.) means crawling is permitted with polite default delay
      rules = { allow: [], disallow: [], crawlDelaySeconds: 1, fetchedAt: now };
    }
    robotsCache.set(origin, rules);
  }

  const pathname = parsed.pathname + parsed.search;
  let longestAllow = 0;
  for (const p of rules.allow) {
    if (pathMatchesPattern(pathname, p) && p.length > longestAllow) {
      longestAllow = p.length;
    }
  }

  let longestDisallow = 0;
  for (const p of rules.disallow) {
    if (pathMatchesPattern(pathname, p) && p.length > longestDisallow) {
      longestDisallow = p.length;
    }
  }

  const allowed = longestDisallow === 0 || longestAllow >= longestDisallow;
  const crawlDelayMs = Math.max(rules.crawlDelaySeconds * 1000, 1000);

  return {
    allowed,
    crawlDelayMs,
    reason: allowed ? undefined : `Disallowed by ${origin}/robots.txt`,
  };
}

export async function enforceHostRateLimit(hostname: string, minDelayMs = 1000): Promise<void> {
  const key = hostname.toLowerCase();
  const prev = hostLastAccess.get(key) ?? 0;
  const elapsed = Date.now() - prev;
  if (elapsed < minDelayMs) {
    await new Promise((resolve) => setTimeout(resolve, minDelayMs - elapsed));
  }
  hostLastAccess.set(key, Date.now());
}
