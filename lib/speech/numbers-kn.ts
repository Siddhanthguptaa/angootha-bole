// Deterministic Kannada number words in the Indian system (saavira / laksha / koti).
// Compounds are written with a space ("ಇಪ್ಪತ್ತು ಐದು") rather than sandhi forms; this is
// unambiguous for TTS and listeners. TODO(native review): sandhi forms for polish.

const KN_0_19 = [
  "ಸೊನ್ನೆ", "ಒಂದು", "ಎರಡು", "ಮೂರು", "ನಾಲ್ಕು", "ಐದು", "ಆರು", "ಏಳು", "ಎಂಟು", "ಒಂಬತ್ತು",
  "ಹತ್ತು", "ಹನ್ನೊಂದು", "ಹನ್ನೆರಡು", "ಹದಿಮೂರು", "ಹದಿನಾಲ್ಕು", "ಹದಿನೈದು", "ಹದಿನಾರು", "ಹದಿನೇಳು", "ಹದಿನೆಂಟು", "ಹತ್ತೊಂಬತ್ತು",
];
const KN_TENS = ["", "", "ಇಪ್ಪತ್ತು", "ಮೂವತ್ತು", "ನಲವತ್ತು", "ಐವತ್ತು", "ಅರವತ್ತು", "ಎಪ್ಪತ್ತು", "ಎಂಬತ್ತು", "ತೊಂಬತ್ತು"];
const KN_HUNDREDS = ["", "ನೂರು", "ಇನ್ನೂರು", "ಮುನ್ನೂರು", "ನಾನೂರು", "ಐನೂರು", "ಆರುನೂರು", "ಏಳುನೂರು", "ಎಂಟುನೂರು", "ಒಂಬೈನೂರು"];

export const KN_0_99: string[] = Array.from({ length: 100 }, (_, n) =>
  n < 20 ? KN_0_19[n] : n % 10 === 0 ? KN_TENS[n / 10] : `${KN_TENS[Math.floor(n / 10)]} ${KN_0_19[n % 10]}`,
);

export function knInt(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`knInt: not finite: ${n}`);
  n = Math.trunc(Math.abs(n));
  if (n < 100) return KN_0_99[n];
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000);
  n %= 1_00_00_000;
  const lakh = Math.floor(n / 1_00_000);
  n %= 1_00_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (crore) parts.push(`${knInt(crore)} ಕೋಟಿ`);
  if (lakh) parts.push(`${KN_0_99[lakh]} ಲಕ್ಷ`);
  if (thousand) parts.push(thousand === 1 ? "ಒಂದು ಸಾವಿರ" : `${KN_0_99[thousand]} ಸಾವಿರ`);
  if (hundred) parts.push(KN_HUNDREDS[hundred]);
  if (rest) parts.push(KN_0_99[rest]);
  return parts.join(" ");
}

export function knNumber(x: number): string {
  const [intPart, frac] = Math.abs(x).toString().split(".");
  let s = knInt(Number(intPart));
  if (frac) s += " ಪಾಯಿಂಟ್ " + frac.split("").map((d) => KN_0_99[Number(d)]).join(" ");
  return x < 0 ? `ಮೈನಸ್ ${s}` : s;
}

export function knRupees(x: number): string {
  const rounded = Math.round(x * 100) / 100;
  const rupees = Math.trunc(rounded);
  const paise = Math.round((rounded - rupees) * 100);
  let s = `${knInt(rupees)} ರೂಪಾಯಿ`;
  if (paise) s += ` ${knInt(paise)} ಪೈಸೆ`;
  return s;
}

export function knPercent(x: number): string {
  return `ಶೇಕಡಾ ${knNumber(x)}`;
}
