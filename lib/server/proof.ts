// Acknowledgment / proof document (HTML → PDF). Everything a lender or ombudsman needs to see
// that the terms were explained, understood and agreed — and everything the borrower needs to
// show what they were told.

import type { Session } from "../flow/session";
import { FACT_KEYS } from "../facts";
import { displayValue } from "../speech/render";
import { readFile, sha256 } from "./store";

const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function proofHtml(s: Session): Promise<{ html: string; digest: string }> {
  const photos: string[] = [];
  for (const p of s.pages) {
    const b = await readFile(s.id, p);
    if (b) photos.push(`data:${MIME[p.split(".").pop() ?? "jpg"] ?? "image/jpeg"};base64,${b.toString("base64")}`);
  }
  let audioHash: string | null = null;
  const audioId = s.consent.recorded?.audioId;
  if (audioId) {
    const a = await readFile(s.id, audioId);
    if (a) audioHash = sha256(a);
  }
  // Digest over the evidentiary content: facts, Q&A, checks, consent, audio hash.
  const digest = sha256(
    JSON.stringify({ id: s.id, facts: s.facts, transcript: s.transcript, checks: s.checks, consent: s.consent, audioHash }),
  );

  const outcome = {
    consented: ["Consent recorded", "#1f7a3a"],
    needs_human: ["Needs human explanation — do NOT take signature yet", "#b42318"],
    declined: ["Consent not given", "#b45309"],
    abandoned: ["Abandoned", "#6b6257"],
  }[s.outcome ?? "abandoned"] ?? ["In progress", "#6b6257"];

  const factRows = s.facts
    ? FACT_KEYS.map((k) => {
        const f = s.facts![k];
        const v =
          f.status === "found"
            ? typeof f.value === "number"
              ? displayValue(f.value, /rate|apr/.test(k) ? "percent" : /number_of/.test(k) ? "int" : "rupees")
              : esc(f.value)
            : "";
        const badge = { found: "✓ read & verified", unverified: "⚠ unverified — flagged to agent", not_found: "— not in document" }[f.status];
        return `<tr><td>${esc(k)}</td><td><b>${v}</b></td><td class="${f.status}">${badge}${f.note ? `<br><small>${esc(f.note)}</small>` : ""}</td><td class="src">${esc(f.source_line ?? "")}</td></tr>`;
      }).join("")
    : "";

  const calc = s.calc?.ok
    ? `<p>Cash in hand <b>${displayValue(s.calc.cash_in_hand!, "rupees")}</b> · Total repayable <b>${displayValue(s.calc.total_repay!, "rupees")}</b> · Total cost <b>${displayValue(s.calc.total_cost!, "rupees")}</b> · APR computed from document figures <b>${displayValue(s.calc.apr_computed!, "percent")}</b></p>
       ${s.calc.flags.length ? `<p class="flag">Flags raised to borrower: ${s.calc.flags.map((f) => `${esc(f.code)} (${Object.entries(f.params).map(([k, v]) => `${k}=${v}`).join(", ")})`).join("; ")}</p>` : ""}`
    : `<p>Loan arithmetic not computed (missing/unverified: ${esc(s.calc?.missing.join(", "))})</p>`;

  const checks = s.checks
    .map(
      (c) =>
        `<tr><td>${esc(c.id)}</td><td>${c.passed ? "✓ passed" : c.passed === false ? "✕ failed" : "not reached"}</td><td>${c.answers
          .map((a, i) => `${i + 1}. “${esc(a.text)}” → ${a.correct ? "correct" : "incorrect"}`)
          .join("<br>")}</td></tr>`,
    )
    .join("");

  const transcript = s.transcript
    .map((t) => `<tr class="${t.role}"><td>${esc(new Date(t.at).toLocaleTimeString("en-IN"))}</td><td>${t.role === "app" ? "App" : t.role === "user" ? "Borrower" : "System"}</td><td>${esc(t.text)}${t.intent ? ` <small>[${esc(t.intent)}]</small>` : ""}</td></tr>`)
    .join("");

  const events = s.events.map((e) => `<li>${esc(new Date(e.at).toLocaleString("en-IN"))} — ${esc(e.type)}${e.detail ? `: ${esc(e.detail)}` : ""}</li>`).join("");

  const c = s.consent.recorded;
  const html = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;700&family=Noto+Sans+Devanagari:wght@400;700&family=Noto+Sans+Kannada:wght@400;700&display=swap" rel="stylesheet">
<style>
body{font-family:"Noto Sans","Noto Sans Devanagari","Noto Sans Kannada","Nirmala UI",sans-serif;color:#1d1a16;font-size:11.5px;line-height:1.45}
h1{font-size:20px;margin:0}h2{font-size:14px;margin:18px 0 6px;border-bottom:1.5px solid #1d1a16;padding-bottom:3px}
table{width:100%;border-collapse:collapse}td,th{border:1px solid #d9cfbf;padding:4px 6px;vertical-align:top;text-align:left}
.src{font-family:monospace;font-size:10px;color:#444}.unverified{color:#b45309}.not_found{color:#6b6257}.found{color:#1f7a3a}
.banner{padding:10px 14px;border-radius:8px;color:#fff;font-weight:700;font-size:15px;margin:10px 0;background:${outcome[1]}}
.flag{color:#b45309;font-weight:700}.photos img{max-width:48%;border:1px solid #ccc;margin:4px}
tr.app td{color:#2f3e9e}.meta td:first-child{width:28%;font-weight:700}small{color:#6b6257}
</style></head><body>
<h1>Loan terms explanation &amp; acknowledgment</h1>
<div>Angootha Bole (अँगूठा बोले) · Session ${esc(s.id)}</div>
<div class="banner">${esc(outcome[0])}</div>
<table class="meta">
<tr><td>Lender</td><td>${esc(s.facts?.lender_name.value ?? "—")}</td></tr>
<tr><td>Borrower (from document)</td><td>${esc(s.facts?.borrower_name.value ?? "—")}</td></tr>
<tr><td>Explained in</td><td>${s.lang === "hi" ? "Hindi" : "Kannada"} (voice)</td></tr>
<tr><td>Field agent / branch</td><td>${esc(s.agentName ?? "—")} / ${esc(s.lenderBranch ?? "—")}</td></tr>
<tr><td>Started · last update</td><td>${esc(new Date(s.createdAt).toLocaleString("en-IN"))} · ${esc(new Date(s.updatedAt).toLocaleString("en-IN"))}</td></tr>
<tr><td>Signing for</td><td>${s.consent.proxy === "other" ? `On behalf of someone else: “${esc(s.consent.proxyFor)}”` : s.consent.proxy === "self" ? "Self" : "—"}</td></tr>
${c ? `<tr><td>Consent (own words)</td><td>“${esc(c.utterance)}” — name stated: ${esc(c.name ?? "not stated")} — via ${c.method} — ${esc(new Date(c.at).toLocaleString("en-IN"))}</td></tr>
<tr><td>Consent audio</td><td>${audioId ? `${esc(audioId)}<br>SHA-256 ${audioHash ?? "file missing"}` : "not captured (browser speech mode)"}</td></tr>` : ""}
${s.needsHumanReason ? `<tr><td>Needs human because</td><td>${esc(s.needsHumanReason)}</td></tr>` : ""}
<tr><td>Document reading</td><td>${esc(s.extraction?.model ?? "—")}${s.extraction?.demo ? " (DEMO: sample facts)" : ""}${s.extraction?.disagreements.length ? ` · unverified fields: ${esc(s.extraction.disagreements.join(", "))}` : ""}</td></tr>
<tr><td>Record digest (SHA-256)</td><td style="font-family:monospace">${digest}</td></tr>
</table>
<h2>1. Facts read from the document</h2>
<table><tr><th>Field</th><th>Value</th><th>Status</th><th>Exact source line</th></tr>${factRows}</table>
<h2>2. Arithmetic shown to the borrower (from document figures only)</h2>${calc}
<h2>3. Understanding checks</h2>
<table><tr><th>Question</th><th>Result</th><th>Borrower's answers</th></tr>${checks || "<tr><td colspan=3>Not reached</td></tr>"}</table>
<h2>4. Full conversation transcript</h2>
<table>${transcript}</table>
<h2>5. Audit trail</h2><ul>${events}</ul>
${photos.length ? `<h2>6. Document photo(s)</h2><div class="photos">${photos.map((p) => `<img src="${p}">`).join("")}</div>` : ""}
</body></html>`;
  return { html, digest };
}
