const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /disregard\s+(all\s+)?(prior|above)\s+instructions/gi,
  /you\s+are\s+now\s+(a|an)\s+/gi,
  /<\|im_start\|>|<\|im_end\|>|<\|system\|>/gi,
  /\[INST\]|\[\/INST\]/gi,
  /^\s*(system|assistant|developer)\s*:/gim,
];

/**
 * Sanitizes text extracted from external untrusted webpages and PDFs.
 * Treats all extracted content strictly as inert text data, stripping
 * control characters, script payloads, and prompt-injection sequences.
 */
export function sanitizeUntrustedText(input: string | null | undefined, maxLength = 20000): string {
  if (!input) return "";

  let cleaned = input
    // Remove null bytes & non-printable ASCII control chars except newline/tab
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    // Strip inline HTML tags if any slipped past parser
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[sanitized-text]");
  }

  cleaned = cleaned.replace(/\s+/g, " ").trim();
  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength);
  }
  return cleaned;
}

export function sanitizeSlug(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}
