"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChartColumn, CircleCheck, CircleAlert, FileText } from "lucide-react";
import { BrandMark, Thumbprint } from "@/components/Thumb";

interface Config {
  voice: "sarvam" | "browser";
  llm: boolean;
  model: string | null;
  agentPinRequired?: boolean;
}

export default function Home() {
  const router = useRouter();
  const [agent, setAgent] = useState("");
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [config, setConfig] = useState<Config | null>(null);

  useEffect(() => {
    fetch("/api/config").then(async (r) => {
      setConfig(await r.json());
      try {
        setAgent((a) => a || (localStorage.getItem("agentName") ?? ""));
        setBranch((b) => b || (localStorage.getItem("branch") ?? ""));
      } catch {}
    });
  }, []);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      localStorage.setItem("agentName", agent);
      localStorage.setItem("branch", branch);
    } catch {}
    const r = await fetch("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agentName: agent || undefined, lenderBranch: branch || undefined, pin: pin || undefined }),
    });
    const v = await r.json();
    if (!r.ok) {
      setErr(r.status === 401 ? "That agent PIN didn't match." : v.error ?? "Could not start the session.");
      setBusy(false);
      return;
    }
    router.push(`/s/${v.id}`);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-vermilion text-sheet">
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 py-3">
          <BrandMark />
          <span className="text-[14px] font-bold text-sheet/85">Field agent</span>
        </div>
        <div className="h-1.5 bg-gold" />
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-12 pt-8">
        <h1 className="font-display text-[44px] leading-[1.05] text-ink">
          अँगूठा लगाने से पहले,
          <br />
          <span className="text-vermilion">कागज़ बोलेगा।</span>
        </h1>
        <p className="mt-4 text-[18px] leading-relaxed text-ink">
          The borrower hears every key term of their loan paper in Hindi or Kannada, asks anything by voice, and answers three
          questions to show they understood. Only then do they consent, in their own words. You get the recording and a PDF
          as proof; they get their own copy.
        </p>

        <form onSubmit={start} className="sheet pad isolate mt-8 px-5 pb-6 pt-9">
          <h2 className="font-display text-[28px] text-vermilion">New session</h2>
          <label className="mt-4 block text-[15px] font-bold text-ink-soft" htmlFor="agent">Your name</label>
          <input
            id="agent"
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            autoComplete="name"
            className="mt-1 min-h-12 w-full rounded-md border-2 border-gold-soft bg-sheet px-4 text-[18px] focus:border-peacock"
            placeholder="Ramesh K."
          />
          <label className="mt-4 block text-[15px] font-bold text-ink-soft" htmlFor="branch">Branch</label>
          <input
            id="branch"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="mt-1 min-h-12 w-full rounded-md border-2 border-gold-soft bg-sheet px-4 text-[18px] focus:border-peacock"
            placeholder="Hubballi-2"
          />
          {config?.agentPinRequired && (
            <>
              <label className="mt-4 block text-[15px] font-bold text-ink-soft" htmlFor="pin">Agent PIN</label>
              <input
                id="pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="num mt-1 min-h-12 w-full rounded-md border-2 border-gold-soft bg-sheet px-4 text-[18px] tracking-widest focus:border-peacock"
              />
            </>
          )}
          {err && <p role="alert" className="mt-3 font-bold text-vermilion">{err}</p>}
          <button
            type="submit"
            disabled={busy}
            className="mt-6 flex min-h-16 w-full items-center justify-center gap-3 rounded-lg bg-vermilion text-[21px] font-extrabold text-sheet shadow-[0_8px_18px_-10px_rgba(120,20,10,.8)] disabled:opacity-60"
          >
            <Thumbprint size={26} />
            {busy ? "Starting…" : "Start session"}
            <ArrowRight size={22} strokeWidth={2.6} aria-hidden />
          </button>
          <p className="mt-3 text-[14px] text-ink-soft">
            Then hand the phone to the borrower. You cannot skip steps or give consent for them; every action is logged.
          </p>
        </form>

        <div className="mt-8 grid grid-cols-2 gap-4">
          <Link href="/dashboard" className="sheet flex min-h-24 items-center gap-3 px-4 pb-4 pt-7 font-bold">
            <ChartColumn size={28} className="text-peacock" aria-hidden /> Lender dashboard
          </Link>
          <Link href="/samples" className="sheet flex min-h-24 items-center gap-3 px-4 pb-4 pt-7 font-bold">
            <FileText size={28} className="text-peacock" aria-hidden /> Sample papers
          </Link>
        </div>

        {config && (
          <ul className="mt-8 space-y-2 text-[15px] font-semibold text-ink">
            <li className="flex items-start gap-2">
              {config.voice === "sarvam" ? <CircleCheck size={20} className="shrink-0 text-leaf" /> : <CircleAlert size={20} className="shrink-0 text-vermilion" />}
              {config.voice === "sarvam" ? "Voice: Sarvam Saaras (listening) + Bulbul (speaking)" : "Voice: browser speech fallback. Add SARVAM_API_KEY to .env.local."}
            </li>
            <li className="flex items-start gap-2">
              {config.llm ? <CircleCheck size={20} className="shrink-0 text-leaf" /> : <CircleAlert size={20} className="shrink-0 text-vermilion" />}
              {config.llm ? `Reading papers: ${config.model}, two independent reads` : "Reading papers: sample documents only. Add ANTHROPIC_API_KEY to .env.local."}
            </li>
          </ul>
        )}
      </main>
    </div>
  );
}
