"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FileText, Plus, ReceiptText, TriangleAlert, UserRound } from "lucide-react";
import { BrandMark } from "@/components/Thumb";

interface Row {
  id: string;
  receiptToken: string;
  createdAt: string;
  agent: string | null;
  branch: string | null;
  borrower: string | null;
  lang: string;
  state: string;
  outcome: string;
  reason: string | null;
  seconds: number;
  flags: string[];
  unverified: string[];
  questions: number;
  checks: { id: string; attempts: number; passed: boolean | null }[];
  demo: boolean;
}
interface Data {
  totals: {
    sessions: number; consented: number; needs_human: number; declined: number; in_progress: number; abandoned: number;
    understood_rate: number | null; recent_understood: boolean[]; median_seconds_to_consent: number | null; docs_with_hidden_cost_flags: number;
  };
  checkStats: Record<string, { asked: number; first: number; second: number; failed: number }>;
  topics: Record<string, number>;
  flags: Record<string, number>;
  rows: Row[];
}

const CHECK_LABEL: Record<string, string> = {
  emi: "How much per instalment?",
  count: "How many instalments?",
  default: "What happens if instalments are missed?",
  penalty: "Late payment penalty?",
};
const TOPIC_LABEL: Record<string, string> = {
  late_penalty: "Late penalty", collateral: "Collateral / land", default_consequence: "Missing payments", cash: "Cash in hand",
  total: "Total repayable", interest_rate: "Interest", emi_amount: "Instalment", processing_fee: "Fees", number_of_instalments: "Tenure",
  advice: "Asked for advice", "not in document": "Not in the paper",
};
const FLAG_LABEL: Record<string, string> = {
  apr_mismatch: "Printed APR differs from the paper's own figures",
  flat_rate: "Flat rate hides a higher real rate",
  emi_mismatch: "EMI inconsistent with the stated rate",
  high_deductions: "Upfront deductions above 5%",
  apr_missing: "APR not printed",
};
const OUTCOME_STYLE: Record<string, string> = {
  consented: "bg-leaf text-sheet",
  needs_human: "bg-vermilion text-sheet",
  declined: "bg-marigold text-ink",
  in_progress: "bg-peacock text-sheet",
  abandoned: "bg-ink/15 text-ink",
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
const mmss = (s: number) =>
  s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
const reasonText = (r: string | null) => {
  if (!r) return "—";
  const m = r.match(/^check failed twice: ([a-z]+)$/);
  if (m) return `Failed twice: ${CHECK_LABEL[m[1]] ?? m[1]}`;
  if (r === "key numbers could not be read") return "Key numbers could not be read from the paper";
  return r;
};

export default function Dashboard() {
  const [pin, setPin] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (p: string, quiet = false) => {
    const r = await fetch("/api/dashboard", { headers: { "x-pin": p } });
    if (!r.ok) {
      if (!quiet) setErr("That PIN didn't work. Check DASHBOARD_PIN in .env.local.");
      setData(null);
      return;
    }
    setErr(null);
    setPin(p);
    setData(await r.json());
    try {
      sessionStorage.setItem("pin", p);
    } catch {}
  }, []);

  useEffect(() => {
    let p: string | null = null;
    try {
      p = sessionStorage.getItem("pin");
    } catch {}
    // Try the saved PIN, or no PIN at all: an open (demo) dashboard loads straight away.
    const saved = p ?? "";
    const t = setTimeout(() => void load(saved, true), 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (!data) return;
    const t = setInterval(() => void load(pin), 5000);
    return () => clearInterval(t);
  }, [data, pin, load]);

  const header = (
    <header className="bg-vermilion text-sheet">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
        <BrandMark />
        <span className="text-[15px] font-bold">Lender dashboard</span>
      </div>
      <div className="h-1.5 bg-gold" />
    </header>
  );

  if (!data) {
    return (
      <div className="flex min-h-dvh flex-col">
        {header}
        <main className="flex flex-1 items-center justify-center px-5">
          <form onSubmit={(e) => { e.preventDefault(); void load(pin); }} className="sheet w-full max-w-sm px-6 pb-6 pt-9">
            <h1 className="font-display text-[30px] text-vermilion">Borrower understanding</h1>
            <label htmlFor="pin" className="mt-4 block text-[15px] font-bold text-ink-soft">PIN</label>
            <input id="pin" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} className="num mt-1 min-h-12 w-full rounded-md border-2 border-gold-soft bg-sheet px-4 text-[22px] tracking-widest" />
            <button type="submit" className="mt-4 min-h-12 w-full rounded-md bg-peacock font-bold text-sheet">Open</button>
            {err && <p className="mt-3 font-semibold text-vermilion">{err}</p>}
          </form>
        </main>
      </div>
    );
  }

  const T = data.totals;
  const queue = data.rows.filter((r) => r.outcome === "needs_human");
  const checkEntries = Object.entries(data.checkStats);
  const topicEntries = Object.entries(data.topics).sort((a, b) => b[1] - a[1]);
  const maxTopic = Math.max(1, ...topicEntries.map(([, n]) => n));

  return (
    <div className="flex min-h-dvh flex-col">
      {header}
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-14 pt-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[40px] leading-none text-ink">Borrower understanding</h1>
            <p className="mt-2 text-[15px] font-semibold text-ink/75">
              <span className="num">{T.sessions}</span> sessions · <span className="num">{T.consented}</span> consented · <span className="num">{T.declined}</span> declined ·{" "}
              <span className="num">{T.in_progress}</span> in progress · <span className="num">{T.abandoned}</span> abandoned · refreshes every 5 s
            </p>
          </div>
          <Link href="/" className="inline-flex min-h-12 items-center gap-2 rounded-md bg-ink px-4 font-bold text-sheet">
            <Plus size={18} strokeWidth={3} /> New session
          </Link>
        </div>

        {queue.length > 0 && (
          <section className="mt-7 rounded-md bg-vermilion px-5 py-4 text-sheet">
            <h2 className="flex items-center gap-2 text-[19px] font-extrabold"><UserRound size={22} /> Needs a human explanation · <span className="num">{queue.length}</span></h2>
            <ul className="mt-2 divide-y divide-white/25">
              {queue.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span><b>{r.borrower ?? "Unknown borrower"}</b> · {r.agent ?? "—"} · {reasonText(r.reason)}</span>
                  <a className="inline-flex min-h-12 items-center gap-1.5 font-bold underline" href={`/api/proof/${r.id}`} target="_blank"><FileText size={16} /> Record</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Tear-off date tiles */}
        <div className="mt-7 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tile label="Understood before consent" value={T.understood_rate === null ? "—" : pct(T.understood_rate)} hint="all checks passed within 2 tries · target 80%" tone={T.understood_rate !== null && T.understood_rate >= 0.8 ? "leaf" : "ink"}>
            {T.recent_understood.length > 0 && (
              <div className="mt-3">
                <p className="text-[12px] font-bold text-ink-soft">Latest borrowers, newest first</p>
                <ol className="mt-1 flex gap-1" aria-label="latest borrowers who finished the checks">
                  {T.recent_understood.map((u, i) => (
                    <li key={i} title={u ? "understood" : "needs a human"} className={`h-4 w-4 rounded-sm ${u ? "bg-leaf" : "bg-vermilion"}`} />
                  ))}
                </ol>
              </div>
            )}
          </Tile>
          <Tile label="Median time to consent" value={T.median_seconds_to_consent === null ? "—" : mmss(T.median_seconds_to_consent)} hint="target under 3 min" tone={T.median_seconds_to_consent !== null && T.median_seconds_to_consent < 180 ? "leaf" : "ink"} />
          <Tile label="Needs a human" value={String(T.needs_human)} hint="do not take signature yet" tone={T.needs_human > 0 ? "vermilion" : "ink"} />
          <Tile label="Papers with cost red flags" value={String(T.docs_with_hidden_cost_flags)} hint="APR, flat rate or EMI mismatch" tone={T.docs_with_hidden_cost_flags > 0 ? "vermilion" : "ink"} />
        </div>


        <div className="mt-7 grid gap-6 lg:grid-cols-2">
          <section className="sheet px-5 pb-5 pt-8">
            <h2 className="font-display text-[26px] text-vermilion">Which terms confuse borrowers</h2>
            <p className="text-[14px] font-semibold text-ink-soft">Share of borrowers by check question</p>
            {checkEntries.length === 0 ? (
              <p className="mt-4 text-ink-soft">No checks answered yet.</p>
            ) : (
              <table className="mt-4 w-full text-[14px]">
                <thead>
                  <tr className="text-left text-ink-soft">
                    <th className="pb-2 font-bold">Question</th>
                    <th className="pb-2 text-center font-bold">1st try</th>
                    <th className="pb-2 text-center font-bold">2nd try</th>
                    <th className="pb-2 text-center font-bold">Failed</th>
                  </tr>
                </thead>
                <tbody>
                  {checkEntries.map(([id, s]) => (
                    <tr key={id} className="border-t-2 border-gold-soft">
                      <td className="py-2 pr-2 font-bold">{CHECK_LABEL[id] ?? id} <span className="num font-semibold text-ink-soft">n={s.asked}</span></td>
                      <Heat v={s.first / s.asked} rgb="31,122,58" />
                      <Heat v={s.second / s.asked} rgb="217,142,5" />
                      <Heat v={s.failed / s.asked} rgb="215,38,30" />
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="sheet px-5 pb-5 pt-8">
            <h2 className="font-display text-[26px] text-vermilion">What borrowers ask about</h2>
            <p className="text-[14px] font-semibold text-ink-soft">Spoken questions during the explanation</p>
            <div className="mt-4 space-y-2.5">
              {topicEntries.length === 0 && <p className="text-ink-soft">No questions yet.</p>}
              {topicEntries.map(([k, n]) => (
                <div key={k} className="grid grid-cols-[10rem_1fr_2rem] items-center gap-3 text-[14px]">
                  <span className="truncate font-bold">{TOPIC_LABEL[k] ?? k}</span>
                  <span className="h-3.5 rounded-sm bg-peacock" style={{ width: `${(100 * n) / maxTopic}%` }} />
                  <span className="num font-bold text-ink-soft">{n}</span>
                </div>
              ))}
            </div>
            {Object.keys(data.flags).length > 0 && (
              <>
                <h3 className="sheet-rule mt-5 flex items-center gap-2 pt-4 font-extrabold"><TriangleAlert size={18} className="text-vermilion" /> Cost flags raised to borrowers</h3>
                <ul className="mt-2 space-y-1.5 text-[14px]">
                  {Object.entries(data.flags).map(([k, n]) => (
                    <li key={k} className="flex justify-between gap-3"><span>{FLAG_LABEL[k] ?? k}</span><b className="num">{n}</b></li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        <section className="sheet mt-7 overflow-x-auto px-5 pb-5 pt-8">
          <h2 className="font-display text-[26px] text-vermilion">Sessions</h2>
          <table className="mt-3 w-full min-w-[760px] text-[14px]">
            <thead>
              <tr className="text-left text-ink-soft">
                <th className="pb-2 font-bold">When</th><th className="pb-2 font-bold">Borrower</th><th className="pb-2 font-bold">Agent</th><th className="pb-2 font-bold">Lang</th>
                <th className="pb-2 font-bold">Outcome</th><th className="pb-2 font-bold">Checks</th><th className="pb-2 font-bold">Questions</th><th className="pb-2 font-bold">Time</th><th className="pb-2" />
              </tr>
            </thead>
            <tbody>
              {data.rows.length === 0 && (
                <tr><td colSpan={9} className="py-6 text-center font-semibold text-ink-soft">No sessions yet. Start one from the home screen.</td></tr>
              )}
              {data.rows.map((r) => (
                <tr key={r.id} className="border-t-2 border-gold-soft">
                  <td className="num py-2.5">{new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td className="font-semibold">{r.borrower ?? "—"}{r.demo && <span className="ml-1 text-[12px] font-bold text-ink-soft">sample</span>}</td>
                  <td>{r.agent ?? "—"}</td>
                  <td>{r.lang === "hi" ? "Hindi" : "Kannada"}</td>
                  <td><span className={`rounded px-2 py-0.5 text-[12px] font-extrabold ${OUTCOME_STYLE[r.outcome] ?? ""}`}>{r.outcome.replace("_", " ")}</span></td>
                  <td>
                    <span className="flex gap-1" aria-label={r.checks.map((c) => `${c.id}: ${c.passed ? (c.attempts === 1 ? "first try" : "second try") : c.passed === false ? "failed" : "not reached"}`).join(", ")}>
                      {r.checks.map((c) => (
                        <span key={c.id} className={`h-3.5 w-3.5 rounded-full ${c.passed ? (c.attempts === 1 ? "bg-leaf" : "bg-marigold-deep") : c.passed === false ? "bg-vermilion" : "border-2 border-ink/25"}`} />
                      ))}
                    </span>
                  </td>
                  <td className="num">{r.questions}</td>
                  <td className="num">{r.outcome === "in_progress" ? <span className="inline-flex items-center gap-1.5 font-bold text-peacock"><span className="h-2 w-2 rounded-full bg-peacock" /> live · {mmss(r.seconds)}</span> : mmss(r.seconds)}</td>
                  <td className="whitespace-nowrap">
                    <a className="mr-3 inline-flex items-center gap-1 font-bold text-peacock underline" href={`/api/proof/${r.id}`} target="_blank"><FileText size={15} /> Proof</a>
                    <a className="inline-flex items-center gap-1 font-bold text-peacock underline" href={`/r/${r.receiptToken}`} target="_blank"><ReceiptText size={15} /> Receipt</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}

function Tile({ label, value, hint, tone, children }: { label: string; value: string; hint: string; tone: "leaf" | "vermilion" | "ink"; children?: React.ReactNode }) {
  const color = { leaf: "text-leaf", vermilion: "text-vermilion", ink: "text-ink" }[tone];
  return (
    <div className="sheet pad isolate px-4 pb-4 pt-8">
      <p className="text-[14px] font-bold text-ink-soft">{label}</p>
      <p className={`font-display num mt-1 text-[52px] leading-none ${color}`}>{value}</p>
      <p className="mt-2 text-[13px] font-semibold text-ink-soft">{hint}</p>
      {children}
    </div>
  );
}

function Heat({ v, rgb }: { v: number; rgb: string }) {
  return (
    <td className="px-1 py-1.5">
      <span className="num block rounded px-2 py-2 text-center font-extrabold" style={{ background: `rgba(${rgb},${0.08 + v * 0.85})`, color: v > 0.45 ? "#fffdf7" : "#1d1410" }}>
        {pct(v)}
      </span>
    </td>
  );
}
