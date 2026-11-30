// Two independent reads of the document, then a deterministic cross-check.
//  Pass A: vision → fixed schema (value + verbatim source line + explanations).
//  Pass B: vision → verbatim line-by-line transcription.
// A number is trusted ("found") only if (1) it appears in its own source line and
// (2) that source line is matched by a line from pass B with the same number.
// Anything else becomes "unverified": the app says "I couldn't read this clearly, ask the agent."

import { z } from "zod";
import { emptyFacts } from "../facts";
import { parseNumbers } from "../speech/parse-number";
import { numbersOutsideSlots } from "../speech/render";
import { redact } from "../redact";
import type { FactKey, Field, KfsFacts } from "../types";
import { MODEL, VERIFY_MODEL, structured, type Content } from "./client";

const NUM_KEYS = [
  "loan_amount", "interest_rate", "apr", "emi_amount", "number_of_instalments",
  "processing_fee", "insurance_fee", "other_charges", "late_penalty_amount",
] as const;
const TEXT_KEYS = ["lender_name", "borrower_name", "cooling_off", "grievance_contact"] as const;
const CLAUSE_KEYS = ["late_penalty", "default_consequence", "collateral"] as const;

const status = z.enum(["found", "not_found", "unclear"]);
const numField = z.object({ status, value: z.number().nullable(), source_line: z.string().nullable() });
const textField = z.object({ status, value: z.string().nullable(), source_line: z.string().nullable() });
const clauseField = z.object({
  status,
  value: z.string().nullable(),
  source_line: z.string().nullable(),
  explain_hi: z.string().nullable(),
  explain_kn: z.string().nullable(),
});

const ExtractSchema = z.object({
  is_loan_document: z.boolean(),
  ...Object.fromEntries(NUM_KEYS.map((k) => [k, numField])),
  ...Object.fromEntries(TEXT_KEYS.map((k) => [k, textField])),
  ...Object.fromEntries(CLAUSE_KEYS.map((k) => [k, clauseField])),
  interest_rate_type: z.object({
    status,
    value: z.enum(["flat", "reducing", "unknown"]).nullable(),
    source_line: z.string().nullable(),
  }),
  instalment_frequency: z.object({
    status,
    value: z.enum(["weekly", "fortnightly", "monthly", "other"]).nullable(),
    source_line: z.string().nullable(),
  }),
}) as unknown as z.ZodType<Record<string, unknown> & { is_loan_document: boolean }>;

export interface RawField {
  status: string;
  value: number | string | null;
  source_line: string | null;
  explain_hi?: string | null;
  explain_kn?: string | null;
}

const TranscriptSchema = z.object({
  legible: z.boolean(),
  lines: z.array(z.string()),
});

const EXTRACT_SYSTEM = `You read Indian loan documents (Key Facts Statements, sanction letters, loan cards) from phone photos, for a voice assistant that explains them out loud to borrowers who cannot read them. A wrong number is worse than no number.

Rules:
- source_line: copy the full line or table row VERBATIM from the document, label included, exactly as printed (keep ₹, commas, %).
- value: exactly the number printed in source_line. No arithmetic, no rounding, no unit conversion. Rupee amounts as plain numbers (₹4,850 → 4850). Percentages as numbers (29% → 29). "Nil" / "None" for a fee → 0 with status "found".
- A field that is not in the document → status "not_found", value null, source_line null. Never fill a field from typical values or by calculating it.
- A field that is present but where any digit or word is hard to read → status "unclear".
- interest_rate_type: "flat" or "reducing" only if the document says so; otherwise "unknown".
- instalment_frequency: weekly / fortnightly (also bi-weekly, every 14 days) / monthly, as stated.
- late_penalty_amount: only when the document states one flat rupee amount per late instalment or occurrence.
- For late_penalty, default_consequence and collateral also write:
  explain_hi: simple spoken Hindi in Devanagari for a low-literacy listener, at most 2 short sentences, gender-neutral, only what the line says.
  explain_kn: the same in simple spoken Kannada script.
  Inside explanations NEVER write any number as digits or as words. Write each number as {lit:N}, where N is the number exactly as it appears in source_line. Add :rupees for money or :percent for percentages, e.g. {lit:500:rupees}, {lit:7}, {lit:2:percent}.
- Do not copy Aadhaar, PAN, bank account or phone numbers anywhere.
- is_loan_document: false if the image is not a loan / credit document.`;

const TRANSCRIBE_SYSTEM = `Transcribe every line of text in the document image(s) verbatim, top to bottom, one line per array item. Do not correct, summarise, translate or skip anything. For a table row, join the cells with ": ". Write "?" for any character you cannot read with certainty. Set legible=false if the photo is too blurry, dark or cut off to read reliably.`;

export interface ExtractOutput {
  facts: KfsFacts;
  disagreements: FactKey[];
  isLoanDocument: boolean;
  legible: boolean;
  transcript: string[];
  model: string;
  ms: number;
}

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9ऀ-ॿಀ-೿ ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1),
  );

function overlap(a: string, b: string): number {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / Math.min(A.size, B.size);
}

/** Best matching pass-B line for a pass-A source line. */
function bestLine(source: string, lines: string[]): { line: string; score: number } | null {
  let best: { line: string; score: number } | null = null;
  for (const line of lines) {
    const score = overlap(source, line);
    if (!best || score > best.score) best = { line, score };
  }
  return best;
}

export function crossCheck(
  a: Record<string, unknown>,
  transcript: string[],
  legible: boolean,
): { facts: KfsFacts; disagreements: FactKey[] } {
  const facts = emptyFacts();
  const disagreements: FactKey[] = [];
  const set = (k: FactKey, f: Field) => ((facts as unknown as Record<string, Field>)[k] = f);

  for (const key of Object.keys(facts) as FactKey[]) {
    const r = a[key] as RawField | undefined;
    if (!r || typeof r !== "object" || r.status === "not_found" || r.value === null || r.value === "") {
      set(key, { status: "not_found", value: null, source_line: null });
      continue;
    }
    const source = r.source_line ? redact(r.source_line) : null;
    const base: Field = { status: "found", value: r.value, source_line: source };
    if (r.explain_hi || r.explain_kn) base.explain = { hi: r.explain_hi ?? undefined, kn: r.explain_kn ?? undefined };
    // Drop explanations that smuggle in bare numbers.
    for (const lang of ["hi", "kn"] as const) {
      const e = base.explain?.[lang];
      if (e && numbersOutsideSlots(e).length) delete base.explain![lang];
    }
    const fail = (note: string) => {
      disagreements.push(key);
      set(key, { ...base, status: "unverified", note });
    };
    if (r.status === "unclear") {
      fail("first read marked it hard to read");
      continue;
    }
    if (!source) {
      fail("no source line given");
      continue;
    }
    const match = bestLine(source, transcript);
    if (typeof r.value === "number") {
      const inSource = parseNumbers(source);
      const zeroOk = r.value === 0 && /\b(nil|none|zero|n\/a)\b|:\s*-+\s*$/i.test(source);
      if (!zeroOk && !inSource.some((n) => n === r.value)) {
        fail("number not found in its own source line");
        continue;
      }
      if (!legible && !zeroOk) {
        fail("second read says the photo is not legible");
        continue;
      }
      if (!match || match.score < 0.5) {
        fail("second read could not find this line");
        continue;
      }
      if (match.line.includes("?")) {
        fail("second read could not read every character on this line");
        continue;
      }
      if (!zeroOk && !parseNumbers(match.line).some((n) => n === r.value)) {
        fail("second read shows a different number");
        continue;
      }
    } else if (!match || match.score < 0.5) {
      fail("second read could not find this line");
      continue;
    }
    set(key, base);
  }
  return { facts, disagreements };
}

export async function extractFacts(images: { data: Buffer; mime: string }[]): Promise<ExtractOutput | null> {
  const t0 = Date.now();
  const imgs: Content = images.map((im) => ({
    type: "image" as const,
    source: { type: "base64" as const, media_type: im.mime as "image/jpeg", data: im.data.toString("base64") },
  }));
  const [a, b] = await Promise.all([
    structured({
      schema: ExtractSchema,
      system: EXTRACT_SYSTEM,
      content: [...imgs, { type: "text", text: "Extract the key facts from this loan document." }],
      effort: "medium",
      maxTokens: 16000,
    }),
    structured({
      schema: TranscriptSchema,
      system: TRANSCRIBE_SYSTEM,
      content: [...imgs, { type: "text", text: "Transcribe this document verbatim." }],
      effort: "low",
      model: VERIFY_MODEL(),
      maxTokens: 16000,
    }),
  ]);
  if (!a || !b) return null;
  const transcript = b.lines.map(redact);
  const { facts, disagreements } = crossCheck(a, transcript, b.legible);
  return {
    facts,
    disagreements,
    isLoanDocument: a.is_loan_document,
    legible: b.legible,
    transcript,
    model: MODEL() === VERIFY_MODEL() ? MODEL() : `${MODEL()} + ${VERIFY_MODEL()}`,
    ms: Date.now() - t0,
  };
}
