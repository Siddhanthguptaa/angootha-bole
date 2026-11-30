import type { Session } from "@/lib/flow/session";
import { listSessions } from "@/lib/server/store";

// A session idle this long is treated as abandoned. Sessions older than MAX_LIVE_MS are never shown as live,
// even if someone reopened them, because a borrower session that spans hours is stalled, not in progress.
const STALE_MS = 30 * 60 * 1000;
const MAX_LIVE_MS = 2 * 60 * 60 * 1000;

function activeEnd(s: Session): string {
  let last = Date.parse(s.createdAt);
  for (const t of s.transcript) {
    const at = Date.parse(t.at);
    if (at - last > STALE_MS) break;
    last = Math.max(last, at);
  }
  return new Date(last).toISOString();
}

export async function GET(req: Request) {
  const pin = req.headers.get("x-pin") ?? new URL(req.url).searchParams.get("pin");
  // No DASHBOARD_PIN configured = open dashboard (e.g. a public hackathon demo).
  const required = process.env.OPEN_ACCESS === "1" ? undefined : process.env.DASHBOARD_PIN;
  if (required && pin !== required) return Response.json({ error: "bad pin" }, { status: 401 });

  const all = (await listSessions()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const now = Date.now();
  const rows = all.map((s) => {
    const stalled = now - Date.parse(s.updatedAt) > STALE_MS || now - Date.parse(s.createdAt) > MAX_LIVE_MS;
    const terminal = s.outcome ?? (stalled ? "abandoned" : "in_progress");
    // Consented: time to consent. Live: time elapsed so far. Otherwise: time to the last activity
    // before the first idle gap, so a session reopened hours later doesn't read as hours long.
    const end = s.consent.recorded?.at ?? (terminal === "in_progress" ? new Date(now).toISOString() : activeEnd(s));
    return {
      id: s.id,
      receiptToken: s.receiptToken,
      createdAt: s.createdAt,
      agent: s.agentName ?? null,
      branch: s.lenderBranch ?? null,
      borrower: s.facts?.borrower_name.status === "found" ? String(s.facts.borrower_name.value) : null,
      lender: s.facts?.lender_name.status === "found" ? String(s.facts.lender_name.value) : null,
      lang: s.lang,
      state: s.state,
      outcome: terminal,
      reason: s.needsHumanReason ?? null,
      seconds: Math.round((Date.parse(end) - Date.parse(s.createdAt)) / 1000),
      flags: s.calc?.flags.map((f) => f.code) ?? [],
      unverified: s.extraction?.disagreements ?? [],
      questions: s.questionsAsked.length,
      checks: s.checks.map((c) => ({ id: c.id, attempts: c.attempts, passed: c.passed })),
      demo: !!s.extraction?.demo,
    };
  });

  const checkStats: Record<string, { asked: number; first: number; second: number; failed: number }> = {};
  for (const s of all)
    for (const c of s.checks) {
      if (!c.attempts) continue;
      const st = (checkStats[c.id] ??= { asked: 0, first: 0, second: 0, failed: 0 });
      st.asked++;
      if (c.passed && c.attempts === 1) st.first++;
      else if (c.passed) st.second++;
      else if (c.passed === false) st.failed++;
    }

  const topics: Record<string, number> = {};
  for (const s of all) for (const q of s.questionsAsked) topics[q.topic ?? "not in document"] = (topics[q.topic ?? "not in document"] ?? 0) + 1;

  const flags: Record<string, number> = {};
  for (const r of rows) for (const f of r.flags) flags[f] = (flags[f] ?? 0) + 1;

  // Sessions where the checks finished: either all passed, or one failed twice (needs human).
  const reached = all.filter((s) => s.checks.length && (s.checks.every((c) => c.passed) || s.checks.some((c) => c.passed === false)));
  const passedWithin2 = reached.filter((s) => s.checks.every((c) => c.passed)).length;
  // Most recent first: did each borrower who finished the checks understand?
  const recentUnderstood = reached.slice(0, 12).map((s) => s.checks.every((c) => c.passed));
  const consentTimes = rows.filter((r) => r.outcome === "consented").map((r) => r.seconds).sort((a, b) => a - b);

  return Response.json({
    totals: {
      sessions: rows.length,
      consented: rows.filter((r) => r.outcome === "consented").length,
      needs_human: rows.filter((r) => r.outcome === "needs_human").length,
      declined: rows.filter((r) => r.outcome === "declined").length,
      in_progress: rows.filter((r) => r.outcome === "in_progress").length,
      abandoned: rows.filter((r) => r.outcome === "abandoned").length,
      understood_rate: reached.length ? passedWithin2 / reached.length : null,
      recent_understood: recentUnderstood,
      median_seconds_to_consent: consentTimes.length ? consentTimes[Math.floor(consentTimes.length / 2)] : null,
      docs_with_hidden_cost_flags: rows.filter((r) => r.flags.some((f) => f !== "apr_missing")).length,
    },
    checkStats,
    topics,
    flags,
    rows,
  });
}
