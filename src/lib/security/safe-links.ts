/**
 * Client-and-server-safe URL and JSON-LD helpers (no Node built-in imports).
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

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
