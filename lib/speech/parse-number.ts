// Parse numbers out of a spoken transcript (Hindi / Kannada / English / digits, code-mixed).
// Used to grade check answers deterministically: "चार हज़ार आठ सौ पचास" → 4850.

import { HI_0_99 } from "./numbers-hi";
import { KN_0_99 } from "./numbers-kn";

const UNITS = new Map<string, number>();
HI_0_99.forEach((w, i) => UNITS.set(w, i));
KN_0_99.forEach((w, i) => {
  if (!w.includes(" ")) UNITS.set(w, i);
});
const extraUnits: Record<string, number> = {
  // Hindi spelling variants
  "पांच": 5, "छः": 6, "छै": 6, "छे": 6, "नो": 9, "ग्यारा": 11, "बारा": 12, "पन्द्रह": 15, "सत्तरह": 17,
  "पचास": 50, "साढ़े": NaN, // handled specially below
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
  // Romanised Hindi (most common in code-mixed STT output)
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, che: 6, saat: 7, aath: 8,
  nau: 9, das: 10, gyarah: 11, barah: 12, baarah: 12, bees: 20, tees: 30, chalis: 40, pachas: 50,
  pachaas: 50, saath: 60, sattar: 70, assi: 80, nabbe: 90, chaubis: 24, chaubees: 24, pachis: 25,
  pachees: 25,
};
for (const [k, v] of Object.entries(extraUnits)) if (!Number.isNaN(v)) UNITS.set(k, v);

const MULT = new Map<string, number>([
  ["सौ", 100], ["hundred", 100], ["sau", 100], ["ನೂರು", 100],
  ["हज़ार", 1000], ["हजार", 1000], ["thousand", 1000], ["hazaar", 1000], ["hazar", 1000], ["ಸಾವಿರ", 1000],
  ["लाख", 1_00_000], ["lakh", 1_00_000], ["lac", 1_00_000], ["ಲಕ್ಷ", 1_00_000],
  ["करोड़", 1_00_00_000], ["करोड", 1_00_00_000], ["crore", 1_00_00_000], ["ಕೋಟಿ", 1_00_00_000],
]);
// Kannada hundreds (ಇನ್ನೂರು = 200 …)
const KN_HUNDREDS: Record<string, number> = {
  "ಇನ್ನೂರು": 200, "ಮುನ್ನೂರು": 300, "ನಾನೂರು": 400, "ಐನೂರು": 500, "ಆರುನೂರು": 600, "ಏಳುನೂರು": 700,
  "ಎಂಟುನೂರು": 800, "ಒಂಬೈನೂರು": 900,
};
for (const [k, v] of Object.entries(KN_HUNDREDS)) UNITS.set(k, v);

function normaliseDigits(s: string): string {
  return s
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[೦-೯]/g, (d) => String(d.charCodeAt(0) - 0x0ce6));
}

/** Returns every number mentioned, in order. */
export function parseNumbers(text: string): number[] {
  const s = normaliseDigits(text.toLowerCase())
    .replace(/(\d),(?=\d)/g, "$1") // 4,850 → 4850 ; 1,20,000 → 120000
    .replace(/₹|\brs\.?|रु\.?|ರೂ\.?|%|\/-/g, " ");
  const tokens = s.split(/[\s,?!।|:;()"'“”‘’\-–—/]+/).filter(Boolean);
  const out: number[] = [];
  let total = 0;
  let current = 0;
  let active = false;
  const flush = () => {
    if (active) out.push(total + current);
    total = 0;
    current = 0;
    active = false;
  };
  for (const raw of tokens) {
    const tok = raw.replace(/[.]+$/, "");
    if (/^\d+(\.\d+)?$/.test(tok)) {
      // A bare digit group directly after a completed group starts a new number.
      if (active && current !== 0) flush();
      current += Number(tok);
      active = true;
      continue;
    }
    if (UNITS.has(tok)) {
      const v = UNITS.get(tok)!;
      const low = current % 100;
      // "twenty five" / "ಇಪ್ಪತ್ತು ಐದು" combine; "twelve five" starts a new number.
      const combines = low === 0 || (low % 10 === 0 && v < 10);
      if (active && current !== 0 && !combines) flush();
      current += v;
      active = true;
      continue;
    }
    if (MULT.has(tok)) {
      const m = MULT.get(tok)!;
      if (m === 100) {
        current = (current || 1) * 100;
      } else {
        total += (current || 1) * m;
        current = 0;
      }
      active = true;
      continue;
    }
    if (tok === "दशमलव" || tok === "point") continue;
    flush();
  }
  flush();
  return out;
}

/** True if any number in the transcript equals `expected` (within a rupee / exact for counts). */
export function mentionsNumber(text: string, expected: number, tolerance = 0): boolean {
  return parseNumbers(text).some((n) => Math.abs(n - expected) <= tolerance);
}
