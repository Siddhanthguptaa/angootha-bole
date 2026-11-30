// Mask personal identifiers before anything is stored, logged or shown on the dashboard.
// (DPDP-aware: we keep what the explanation needs, not identity numbers.)

export function redact(text: string): string {
  return (
    text
      // Aadhaar: 12 digits, optionally grouped 4-4-4 → keep last 4
      .replace(/\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/g, (_m, _a, _b, c) => `XXXX XXXX ${c}`)
      // PAN: ABCDE1234F
      .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, (m) => `XXXXX${m.slice(5, 9)}X`)
      // Bank account numbers (9–18 digits, no separators) → keep last 4
      .replace(/\b\d{9,18}\b/g, (m) => `${"X".repeat(m.length - 4)}${m.slice(-4)}`)
      // Indian mobile numbers +91 / 10 digits starting 6-9
      .replace(/(\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, (m) => m.replace(/\d(?=(?:\D*\d){4})/g, "X"))
  );
}
