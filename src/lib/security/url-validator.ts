import dns from "node:dns/promises";
import net from "node:net";

const OFFICIAL_INDIAN_GOV_SUFFIXES = [
  ".gov.in",
  ".nic.in",
  ".ac.in",
  ".res.in",
  ".edu.in",
  ".ernet.in",
  ".org.in",
];

const STRICT_GOV_SUFFIXES = [".gov.in", ".nic.in", ".ac.in", ".res.in", ".ernet.in"];

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "169.254.169.254",
]);

export function isPrivateOrReservedIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;

  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  // IPv6 checks
  const normalized = ip.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA fc00::/7
  if (normalized.startsWith("fe80:")) return true; // Link-local fe80::/10
  if (normalized.startsWith("::ffff:")) {
    const mappedV4 = normalized.slice(7);
    if (net.isIPv4(mappedV4)) return isPrivateOrReservedIp(mappedV4);
  }
  return false;
}

export function normalizeDomain(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, "");
}

export function isOfficialIndianGovDomain(hostnameOrUrl: string): {
  isOfficial: boolean;
  isStrictGov: boolean;
  domain: string;
} {
  let hostname = hostnameOrUrl;
  try {
    if (hostnameOrUrl.includes("://")) {
      hostname = new URL(hostnameOrUrl).hostname;
    }
  } catch {
    // keep raw string
  }
  const domain = normalizeDomain(hostname);
  const isStrictGov = STRICT_GOV_SUFFIXES.some(
    (suffix) => domain === suffix.slice(1) || domain.endsWith(suffix)
  );
  const isOfficial =
    isStrictGov ||
    OFFICIAL_INDIAN_GOV_SUFFIXES.some(
      (suffix) => domain === suffix.slice(1) || domain.endsWith(suffix)
    );
  return { isOfficial, isStrictGov, domain };
}

export function canonicalizeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  parsed.hash = "";
  const trackingParams = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
  ];
  trackingParams.forEach((p) => parsed.searchParams.delete(p));
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }
  return parsed.toString();
}

export async function validateOutboundUrl(rawUrl: string): Promise<{
  ok: boolean;
  url?: URL;
  reason?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: `Unsupported protocol: ${parsed.protocol}` };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Credentials in URL are prohibited" };
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, reason: `Blocked internal hostname: ${host}` };
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return { ok: false, reason: `Blocked private or reserved IP: ${host}` };
    }
    return { ok: true, url: parsed };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length) {
      return { ok: false, reason: "DNS lookup returned no addresses" };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          reason: `DNS resolved to private/reserved IP (${rec.address})`,
        };
      }
    }
  } catch (err) {
    return {
      ok: false,
      reason: `DNS resolution failed: ${err instanceof Error ? err.message : "unknown"}`,
    };
  }

  return { ok: true, url: parsed };
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  headers?: Record<string, string>;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  finalUrl: string;
  contentType: string;
  etag?: string | null;
  lastModified?: string | null;
  buffer?: Buffer;
  text?: string;
  blockedReason?: "ssrf" | "antibot_captcha" | "size_limit" | "network" | "http_error";
  error?: string;
}

const ANTIBOT_PATTERNS = [
  /cf-browser-verification/i,
  /challenge-platform/i,
  /g-recaptcha/i,
  /hcaptcha\.com/i,
  /verify you are human/i,
  /access denied.*cloudflare/i,
];

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const {
    timeoutMs = 15000,
    maxBytes = 8 * 1024 * 1024, // 8 MB cap
    maxRedirects = 4,
    userAgent = "AvsarFinderBot/1.0 (+https://avsarfinder.in/sources)",
    headers = {},
  } = options;

  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateOutboundUrl(currentUrl);
    if (!check.ok || !check.url) {
      return {
        ok: false,
        status: 0,
        finalUrl: currentUrl,
        contentType: "",
        blockedReason: "ssrf",
        error: check.reason || "URL failed SSRF validation",
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(check.url.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml,application/xml,application/rss+xml,application/atom+xml,application/json,application/pdf;q=0.9,*/*;q=0.8",
          ...headers,
        },
      });

      clearTimeout(timer);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          return {
            ok: false,
            status: response.status,
            finalUrl: currentUrl,
            contentType: "",
            blockedReason: "http_error",
            error: "Redirect without location header",
          };
        }
        currentUrl = new URL(location, check.url).toString();
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          finalUrl: currentUrl,
          contentType: response.headers.get("content-type") || "",
          blockedReason:
            response.status === 403 || response.status === 429
              ? "antibot_captcha"
              : "http_error",
          error: `HTTP ${response.status} ${response.statusText}`,
        };
      }

      const contentLengthHeader = response.headers.get("content-length");
      if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
        return {
          ok: false,
          status: response.status,
          finalUrl: currentUrl,
          contentType: response.headers.get("content-type") || "",
          blockedReason: "size_limit",
          error: `Content-Length ${contentLengthHeader} exceeds max ${maxBytes} bytes`,
        };
      }

      const reader = response.body?.getReader();
      if (!reader) {
        return {
          ok: false,
          status: response.status,
          finalUrl: currentUrl,
          contentType: response.headers.get("content-type") || "",
          blockedReason: "network",
          error: "Empty response stream",
        };
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          return {
            ok: false,
            status: response.status,
            finalUrl: currentUrl,
            contentType: response.headers.get("content-type") || "",
            blockedReason: "size_limit",
            error: `Stream exceeded max ${maxBytes} bytes`,
          };
        }
        chunks.push(value);
      }

      const buffer = Buffer.concat(chunks);
      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      const isBinary = contentType.includes("application/pdf") || contentType.includes("octet-stream");
      const text = isBinary ? undefined : buffer.toString("utf-8");

      if (text && ANTIBOT_PATTERNS.some((p) => p.test(text.slice(0, 8000)))) {
        return {
          ok: false,
          status: response.status,
          finalUrl: currentUrl,
          contentType,
          blockedReason: "antibot_captcha",
          error: "Anti-bot or CAPTCHA challenge detected; skipping per policy",
        };
      }

      return {
        ok: true,
        status: response.status,
        finalUrl: currentUrl,
        contentType,
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
        buffer,
        text,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        status: 0,
        finalUrl: currentUrl,
        contentType: "",
        blockedReason: "network",
        error: err instanceof Error ? err.message : "Fetch error",
      };
    }
  }

  return {
    ok: false,
    status: 0,
    finalUrl: currentUrl,
    contentType: "",
    blockedReason: "ssrf",
    error: `Exceeded maximum ${maxRedirects} redirects`,
  };
}

/**
 * Validates that a post-auth or internal redirect target is a strictly relative
 * same-origin path (blocks open redirects like "//evil.com", "https://...", "/\\").
 */
export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return fallback;
  }
  try {
    const test = new URL(trimmed, "https://avsarfinder.local");
    if (test.origin !== "https://avsarfinder.local") {
      return fallback;
    }
    return `${test.pathname}${test.search}${test.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Returns a safe http/https URL for external <a> links, or null for unsafe schemes.
 */
export function getSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

/**
 * Escapes "<" inside JSON-LD so untrusted strings cannot break out of <script>.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
