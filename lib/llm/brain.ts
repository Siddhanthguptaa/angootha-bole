// LLM-backed "brain" for the state machine: bounded jobs only, each with a schema.
// The machine validates every output (no bare numbers, cited fields must exist).

import { z } from "zod";
import type { Brain } from "../flow/machine";
import type { Intent } from "../flow/intent";
import { FACT_KEYS } from "../facts";
import type { CalcResult, FactKey, KfsFacts, Lang } from "../types";
import { llmEnabled, structured } from "./client";

const LANG_NAME: Record<Lang, string> = { hi: "Hindi (Devanagari script)", kn: "Kannada (Kannada script)" };

const IntentSchema = z.object({
  intent: z.enum(["yes", "no", "unsure", "stop", "repeat", "next", "advice", "question", "unclear"]),
});

const AnswerSchema = z.object({
  heard: z.string(),
  kind: z.enum(["answer", "not_in_document", "advice"]),
  template: z.string(),
  cited: z.array(z.enum(FACT_KEYS as [FactKey, ...FactKey[]])),
});

const GradeSchema = z.object({ correct: z.boolean() });
const NumberSchema = z.object({ number: z.number().nullable() });

function factSheet(facts: KfsFacts, calc: CalcResult | null): string {
  const rows = FACT_KEYS.map((k) => {
    const f = facts[k];
    if (f.status === "found") return `- ${k} = ${JSON.stringify(f.value)}  (source: "${f.source_line}")`;
    if (f.status === "unverified") return `- ${k}: UNVERIFIED (could not be read reliably; do not use)`;
    return `- ${k}: NOT IN DOCUMENT`;
  });
  const c = calc?.ok
    ? [
        `- calc.cash_in_hand = ${calc.cash_in_hand} (loan minus upfront deductions)`,
        `- calc.total_repay = ${calc.total_repay} (instalment × number of instalments)`,
        `- calc.total_cost = ${calc.total_cost} (total repay minus cash in hand)`,
        `- calc.deductions = ${calc.deductions}`,
        `- calc.apr = ${calc.apr_computed} (annual % cost computed from the document's own numbers)`,
      ]
    : ["- calc.*: not available"];
  return [...rows, ...c].join("\n");
}

const ANSWER_SYSTEM = (lang: Lang) => `You answer a borrower's spoken question about THEIR loan document, out loud, in ${LANG_NAME[lang]}.
The borrower may have low literacy and may mix Hindi/Kannada with English words like EMI, loan, interest — keep such words if natural.

Facts from the document (the only things you may use):
{FACTS}

Output:
- heard: the borrower's question restated briefly in ${LANG_NAME[lang]} (you may repeat numbers the borrower said).
- kind: "answer" if the facts answer it; "not_in_document" if they don't; "advice" if they ask what they should decide (e.g. should I take this loan).
- template: the spoken answer, at most 2 short sentences, simple words, gender-neutral. NEVER write a number as digits or words. Insert numbers only as slots: {fact_key} (e.g. {emi_amount}, {loan_amount}, {late_penalty_amount}, {calc.total_repay}, {calc.cash_in_hand}, {calc.apr}, {interest_rate}, {number_of_instalments}), or {lit:N} for a number N that appears verbatim in a cited fact's source line. For text clauses, explain the meaning in simple words.
- cited: the fact keys your answer relies on.
Only say what the document says. Never guess, never give advice, never use UNVERIFIED or missing facts (say it is not clear / not written, and to ask the agent).`;

export function makeBrain(): Brain {
  if (!llmEnabled()) return {};
  return {
    async classify(text, ctx) {
      const r = await structured({
        schema: IntentSchema,
        system: `Classify the borrower's spoken reply in a voice app that explains a loan document. Current step: ${ctx.state}.${ctx.question ? ` The app just asked: "${ctx.question}"` : ""}
yes = understood / agrees / continue; no = did not understand / disagrees; unsure = hesitates, "don't know", wants time; stop = wants the app to pause; repeat = asks to hear it again; next = move on; advice = asks what they should decide; question = asks about the document; unclear = noise or meaningless.
When the step is "consent": "yes" ONLY for a clear, unconditional agreement to the loan terms. Any condition, doubt, "but", or question → "unsure" or "question".`,
        content: `Reply: """${text}"""`,
        effort: "low",
        maxTokens: 2000,
      });
      return (r?.intent as Intent) ?? null;
    },

    async answer({ text, lang, facts, calc }) {
      const r = await structured({
        schema: AnswerSchema,
        system: ANSWER_SYSTEM(lang).replace("{FACTS}", factSheet(facts, calc)),
        content: `Question: """${text}"""`,
        effort: "low",
        maxTokens: 4000,
      });
      if (!r) return null;
      return { heard: r.heard, template: r.template, cited: r.cited, answerable: r.kind === "answer", advice: r.kind === "advice" };
    },

    async gradeMeaning({ question, expected, answer, lang }) {
      const r = await structured({
        schema: GradeSchema,
        system: `You check whether a borrower understood one clause of their loan document. They answered out loud in ${LANG_NAME[lang]} or mixed language; the transcript may have small speech-recognition errors. Mark correct if the answer captures the main consequence in the clause (exact words not needed). Mark incorrect if it is wrong, vague ("kuch hoga"), "don't know", or about something else.`,
        content: `Question: ${question}\nClause: ${expected}\nBorrower's answer: """${answer}"""`,
        effort: "low",
        maxTokens: 2000,
      });
      return r ? r.correct : null;
    },

    async heardNumber(text) {
      const r = await structured({
        schema: NumberSchema,
        system: `Extract the single number the speaker said (Hindi, Kannada, English or mixed; words or digits). Return null if no number was said. Rupee amounts as plain numbers.`,
        content: `"""${text}"""`,
        effort: "low",
        maxTokens: 1000,
      });
      return r?.number ?? null;
    },
  };
}
