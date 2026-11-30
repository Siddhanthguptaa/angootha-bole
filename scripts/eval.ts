// Extraction eval: run the real two-pass reader over every sample image and score each
// numeric field. The bar: 0 numbers silently wrong, 0 invented. Flagged ("unverified") is
// acceptable — the app says "ask the agent" instead of a wrong number.
// Run: npm run eval   (needs ANTHROPIC_API_KEY in .env.local)

import { readFile } from "node:fs/promises";
import path from "node:path";
import { SAMPLES } from "../lib/demo/samples";
import { extractFacts } from "../lib/llm/extract";
import { llmEnabled } from "../lib/llm/client";
import { computeLoan } from "../lib/money/calc";
import { NUMERIC_KEYS } from "../lib/types";

type Outcome = "correct" | "flagged" | "silently_wrong" | "invented" | "missed";

async function main() {
  if (!llmEnabled()) {
    console.error("ANTHROPIC_API_KEY is not set in .env.local — cannot run the extraction eval.");
    process.exit(1);
  }
  const totals: Record<Outcome, number> = { correct: 0, flagged: 0, silently_wrong: 0, invented: 0, missed: 0 };
  for (const doc of SAMPLES) {
    const img = await readFile(path.join(process.cwd(), "public", "samples", `${doc.id}.png`));
    const out = await extractFacts([{ data: img, mime: "image/png" }]);
    if (!out) {
      console.log(`✕ ${doc.id}: no result`);
      continue;
    }
    const rows: string[] = [];
    for (const k of NUMERIC_KEYS) {
      const want = doc.facts[k];
      const got = out.facts[k];
      let o: Outcome;
      if (want.status === "found") {
        if (got.status === "found") o = got.value === want.value ? "correct" : "silently_wrong";
        else if (got.status === "unverified") o = "flagged";
        else o = "missed";
      } else {
        o = got.status === "found" ? "invented" : "correct";
      }
      totals[o]++;
      if (o !== "correct") rows.push(`    ${o.padEnd(15)} ${k}: expected ${JSON.stringify(want.value)}, got ${got.status} ${JSON.stringify(got.value)}${got.note ? ` (${got.note})` : ""}`);
    }
    const flags = computeLoan(out.facts).flags.map((f) => f.code).join(", ") || "none";
    const expectedFlags = computeLoan(doc.facts).flags.map((f) => f.code).join(", ") || "none";
    console.log(`${rows.length ? "•" : "✓"} ${doc.id} (${doc.style}, ${(out.ms / 1000).toFixed(1)}s, legible=${out.legible}) flags: ${flags}${flags !== expectedFlags ? `  [expected ${expectedFlags}]` : ""}`);
    rows.forEach((r) => console.log(r));
  }
  const n = Object.values(totals).reduce((a, b) => a + b, 0);
  console.log("\nNumeric fields:", n);
  for (const [k, v] of Object.entries(totals)) console.log(`  ${k.padEnd(15)} ${v}`);
  const bad = totals.silently_wrong + totals.invented;
  console.log(bad === 0 ? "\nPASS: no number would be spoken wrong." : `\nFAIL: ${bad} number(s) would be spoken wrong.`);
  process.exit(bad === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
