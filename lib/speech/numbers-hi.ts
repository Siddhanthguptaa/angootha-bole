// Deterministic Hindi number words in the Indian system (hazaar / lakh / crore).
// The LLM never writes numbers; this is how every number is spoken in Hindi.

export const HI_0_99: string[] = [
  "शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ",
  "दस", "ग्यारह", "बारह", "तेरह", "चौदह", "पंद्रह", "सोलह", "सत्रह", "अठारह", "उन्नीस",
  "बीस", "इक्कीस", "बाईस", "तेईस", "चौबीस", "पच्चीस", "छब्बीस", "सत्ताईस", "अट्ठाईस", "उनतीस",
  "तीस", "इकतीस", "बत्तीस", "तैंतीस", "चौंतीस", "पैंतीस", "छत्तीस", "सैंतीस", "अड़तीस", "उनतालीस",
  "चालीस", "इकतालीस", "बयालीस", "तैंतालीस", "चवालीस", "पैंतालीस", "छियालीस", "सैंतालीस", "अड़तालीस", "उनचास",
  "पचास", "इक्यावन", "बावन", "तिरपन", "चौवन", "पचपन", "छप्पन", "सत्तावन", "अट्ठावन", "उनसठ",
  "साठ", "इकसठ", "बासठ", "तिरसठ", "चौंसठ", "पैंसठ", "छियासठ", "सड़सठ", "अड़सठ", "उनहत्तर",
  "सत्तर", "इकहत्तर", "बहत्तर", "तिहत्तर", "चौहत्तर", "पचहत्तर", "छिहत्तर", "सतहत्तर", "अठहत्तर", "उन्यासी",
  "अस्सी", "इक्यासी", "बयासी", "तिरासी", "चौरासी", "पचासी", "छियासी", "सत्तासी", "अट्ठासी", "नवासी",
  "नब्बे", "इक्यानबे", "बानबे", "तिरानबे", "चौरानबे", "पंचानबे", "छियानबे", "सत्तानबे", "अट्ठानबे", "निन्यानबे",
];

/** Integer → Hindi words. Supports 0 … 99,99,99,99,999 (crores). */
export function hiInt(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`hiInt: not finite: ${n}`);
  n = Math.trunc(Math.abs(n));
  if (n < 100) return HI_0_99[n];
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000);
  n %= 1_00_00_000;
  const lakh = Math.floor(n / 1_00_000);
  n %= 1_00_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (crore) parts.push(`${hiInt(crore)} करोड़`);
  if (lakh) parts.push(`${HI_0_99[lakh]} लाख`);
  if (thousand) parts.push(`${HI_0_99[thousand]} हज़ार`);
  if (hundred) parts.push(`${HI_0_99[hundred]} सौ`);
  if (rest) parts.push(HI_0_99[rest]);
  return parts.join(" ");
}

/** Decimal → Hindi words, digit-by-digit after the point ("चौबीस दशमलव पाँच"). */
export function hiNumber(x: number): string {
  const neg = x < 0;
  const [intPart, frac] = Math.abs(x).toString().split(".");
  let s = hiInt(Number(intPart));
  if (frac) s += " दशमलव " + frac.split("").map((d) => HI_0_99[Number(d)]).join(" ");
  return neg ? `माइनस ${s}` : s;
}

export function hiRupees(x: number): string {
  const rounded = Math.round(x * 100) / 100;
  const rupees = Math.trunc(rounded);
  const paise = Math.round((rounded - rupees) * 100);
  let s = `${hiInt(rupees)} रुपये`;
  if (paise) s += ` ${hiInt(paise)} पैसे`;
  return s;
}

export function hiPercent(x: number): string {
  return `${hiNumber(x)} प्रतिशत`;
}
