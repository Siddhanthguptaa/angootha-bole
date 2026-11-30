// Slot renderer: the ONLY place numbers enter speech or screen text.
// Templates (hand-written or LLM-produced) contain slots like {emi_amount:rupees}.
// Values come from extracted facts / calc results, never from model text.

import type { CalcResult, KfsFacts, Lang } from "../types";
import { hiInt, hiNumber, hiPercent, hiRupees } from "./numbers-hi";
import { knInt, knNumber, knPercent, knRupees } from "./numbers-kn";
import { parseNumbers } from "./parse-number";

export type SlotFormat = "rupees" | "percent" | "int" | "number" | "text";

export interface Rendered {
  speak: string; // for TTS: numbers as words
  display: string; // for screen: numbers as digits
  missing: string[]; // slots that had no trustworthy value
}

const SLOT_RE = /\{([a-z_.]+)(?::(rupees|percent|int|number|text))?\}/g;

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function displayValue(v: number | string, fmt: SlotFormat): string {
  if (typeof v === "string") return v;
  switch (fmt) {
    case "rupees":
      return `₹${inr.format(v)}`;
    case "percent":
      return `${inr.format(v)}%`;
    default:
      return inr.format(v);
  }
}

export function speakValue(v: number | string, fmt: SlotFormat, lang: Lang): string {
  if (typeof v === "string") return v;
  const hi = lang === "hi";
  switch (fmt) {
    case "rupees":
      return hi ? hiRupees(v) : knRupees(v);
    case "percent":
      return hi ? hiPercent(v) : knPercent(v);
    case "int":
      return hi ? hiInt(Math.round(v)) : knInt(Math.round(v));
    default:
      return hi ? hiNumber(v) : knNumber(v);
  }
}

export type SlotValues = Record<string, number | string | null | undefined>;

/** Flatten facts + calc into a slot table. Unverified / not_found facts map to null. */
export function slotTable(facts: KfsFacts | null, calc: CalcResult | null, extra: SlotValues = {}): SlotValues {
  const t: SlotValues = {};
  if (facts) {
    for (const [k, f] of Object.entries(facts)) t[k] = f.status === "found" ? f.value : null;
  }
  if (calc?.ok) {
    t["calc.cash_in_hand"] = calc.cash_in_hand;
    t["calc.total_repay"] = calc.total_repay;
    t["calc.total_cost"] = calc.total_cost;
    t["calc.deductions"] = calc.deductions;
    t["calc.apr"] = calc.apr_computed;
  }
  return { ...t, ...extra };
}

const DEFAULT_FMT: Record<string, SlotFormat> = {
  loan_amount: "rupees",
  emi_amount: "rupees",
  processing_fee: "rupees",
  insurance_fee: "rupees",
  other_charges: "rupees",
  late_penalty_amount: "rupees",
  interest_rate: "percent",
  apr: "percent",
  number_of_instalments: "int",
  "calc.cash_in_hand": "rupees",
  "calc.total_repay": "rupees",
  "calc.total_cost": "rupees",
  "calc.deductions": "rupees",
  "calc.apr": "percent",
};

const LIT_RE = /\{lit:(\d+(?:\.\d+)?)(?::(rupees|percent|int|number))?\}/g;

/**
 * Render a template. `allowedLits` = numbers that appear verbatim in the cited source lines;
 * a {lit:N} not in that set is treated as missing (never spoken).
 */
export function render(template: string, slots: SlotValues, lang: Lang, allowedLits: number[] = []): Rendered {
  const missing: string[] = [];
  const allowed = new Set(allowedLits);
  const withLits = (mode: "speak" | "display") => (_m: string, raw: string, fmt?: SlotFormat) => {
    const v = Number(raw);
    if (!allowed.has(v)) {
      if (mode === "speak") missing.push(`lit:${raw}`);
      return "—";
    }
    const f = fmt ?? "number";
    return mode === "speak" ? speakValue(v, f, lang) : displayValue(v, f);
  };
  const sub = (mode: "speak" | "display") =>
    template.replace(LIT_RE, withLits(mode)).replace(SLOT_RE, (_m, key: string, fmt?: SlotFormat) => {
      const v = slots[key];
      const f: SlotFormat = fmt ?? DEFAULT_FMT[key] ?? (typeof v === "number" ? "number" : "text");
      if (v === null || v === undefined || v === "") {
        if (mode === "speak") missing.push(key);
        return "—";
      }
      return mode === "speak" ? speakValue(v, f, lang) : displayValue(v, f);
    });
  // Model-written templates sometimes put their own "₹" before a rupee slot. The slot already carries
  // the unit, so drop the duplicate: "₹₹500" on screen, "₹पाँच सौ रुपये" in speech.
  const speak = sub("speak").replace(/₹\s*/g, "");
  const display = sub("display").replace(/₹\s*₹/g, "₹");
  return { speak, display, missing };
}

/**
 * Guard for model-written text: it must not contain any number outside slots.
 * Returns the list of offending numbers (empty = safe).
 */
export function numbersOutsideSlots(template: string): number[] {
  const stripped = template.replace(LIT_RE, " ").replace(SLOT_RE, " ");
  return parseNumbers(stripped);
}
