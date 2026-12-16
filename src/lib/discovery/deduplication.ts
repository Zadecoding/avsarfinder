export * from "./deduplicator";

/**
 * Normalizes a title for fuzzy duplicate matching across different portals
 * (e.g., an official portal and a secondary summary pointing to the same recruitment).
 */
export function normalizeTitleFingerprint(title: string, authority = ""): string {
  return `${title} ${authority}`
    .toLowerCase()
    .replace(/\b(202\d|advt|notification|recruitment|online\s+form|apply\s+online)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isLikelyDuplicateTitle(a: string, b: string): boolean {
  const tokensA = new Set(normalizeTitleFingerprint(a).split(" ").filter((t) => t.length > 2));
  const tokensB = new Set(normalizeTitleFingerprint(b).split(" ").filter((t) => t.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const jaccard = overlap / (tokensA.size + tokensB.size - overlap);
  return jaccard >= 0.78;
}
