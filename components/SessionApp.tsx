"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Check, CircleHelp, Ellipsis, FileText, Handshake, Pause, Play, ReceiptText, RotateCcw, UserRound, X,
} from "lucide-react";
import type { FlowEvent } from "@/lib/flow/machine";
import type { PointId, Say } from "@/lib/flow/session";
import type { ClientView } from "@/lib/server/flow";
import type { Quality } from "@/lib/client/image";
import { VoiceEngine, type EngineStatus, type VoiceMode } from "@/lib/voice/engine";
import { SAMPLES } from "@/lib/demo/samples";
import { PointSheet, TermMarks, termShort } from "./Cards";
import { Camera } from "./Camera";
import { STEPS, UI } from "./labels";
import { BrandMark, Thumbprint } from "./Thumb";

interface Config {
  voice: VoiceMode;
  llm: boolean;
  model: string | null;
}

const STEP_OF: Record<string, string> = {
  summary: "explain", consent_proxy: "consent", consent_confirm: "consent", needs_human: "check", declined: "consent",
};
const TERMINAL = ["proof", "needs_human", "declined"];
const POINTS: PointId[] = ["amount", "instalment", "total", "rate", "penalty", "consequence"];

export default function SessionApp({ id }: { id: string }) {
  const [view, setView] = useState<ClientView | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [caption, setCaption] = useState<Say[]>([]);
  const [lineIdx, setLineIdx] = useState(0);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [tearing, setTearing] = useState<PointId | null>(null);
  const engine = useRef<VoiceEngine | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const extracting = useRef(false);
  const shown = useRef<ClientView | null>(null);

  useEffect(() => {
    fetch(`/api/session/${id}`).then(async (r) => (r.ok ? setView(await r.json()) : setError("Session not found")));
    fetch("/api/config").then(async (r) => setConfig(await r.json()));
    return () => void engine.current?.destroy();
  }, [id]);

  const lang = view?.lang ?? "hi";
  const t = UI[lang];

  /** Show a new view; if the borrower moved past a term, tear its sheet off the pad. */
  const show = useCallback((v: ClientView) => {
    const prev = shown.current;
    if (prev && prev.state === "explain" && (v.pointIndex > prev.pointIndex || v.state !== "explain")) {
      const gone = prev.points[prev.pointIndex];
      if (gone) {
        setTearing(gone);
        setTimeout(() => setTearing(null), 440);
      }
    }
    shown.current = v;
    setView(v);
  }, []);

  const handle = useCallback(
    async (first: ClientView | null) => {
      let v = first;
      while (v) {
        show(v);
        const e = engine.current;
        if (!e) return;
        e.lang = v.lang;
        if (v.say.length) {
          setCaption(v.say);
          setLineIdx(0);
        }
        await e.speak(v.say, setLineIdx);
        if (v.state === "extract" && !extracting.current) {
          extracting.current = true;
          try {
            const r = await fetch(`/api/session/${id}/extract`, { method: "POST" });
            v = (await r.json()) as ClientView;
          } catch {
            setError("Reading the document failed. Check the connection and try again.");
            v = null;
          } finally {
            extracting.current = false;
          }
          continue;
        }
        if (v.listen) e.listen();
        v = null;
      }
    },
    [id, show],
  );

  const post = useCallback(
    (url: string, init: RequestInit) =>
      (chain.current = chain.current.then(async () => {
        setBusy(true);
        try {
          const r = await fetch(url, init);
          const v = (await r.json()) as ClientView & { error?: string };
          if (!r.ok) throw new Error(v.error || `HTTP ${r.status}`);
          await handle(v);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      })),
    [handle],
  );

  const send = useCallback(
    (ev: FlowEvent) =>
      post(`/api/session/${id}/event`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ev) }),
    [id, post],
  );

  async function begin() {
    if (!config || !view) return;
    const demo = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1";
    const e = new VoiceEngine(id, demo ? "silent" : config.voice, {
      onUtterance: ({ text, lang: l, audioId }) => {
        setHeard(text);
        void send({ type: "utterance", text, lang: l, audioId });
      },
      onSilence: () => void send({ type: "silence" }),
      onStatus: setStatus,
      onError: (m) => setError(m),
    });
    engine.current = e;
    if (demo) {
      // Scripted demo recorder: feed borrower lines as if heard, and read back what is on screen.
      // eslint-disable-next-line react-hooks/immutability -- deliberate global, only with ?demo=1, for the video recorder
      (window as unknown as { __demo: unknown }).__demo = {
        say: (text: string) => {
          setHeard(text);
          return send({ type: "utterance", text, lang: null });
        },
        press: (value: "yes" | "no" | "repeat" | "next" | "resume") => send({ type: "button", value }),
        sample: (sampleId: string) => pickSample(sampleId),
        idle: () => chain.current,
      };
    }
    setStarted(true);
    shown.current = view;
    try {
      await e.start();
    } catch (err) {
      setError(`Microphone: ${(err as Error).message}`);
    }
    if (view.state === "start") void send({ type: "begin" });
    else if (["explain", "check", "consent_proxy", "consent", "consent_confirm"].includes(view.state)) void send({ type: "button", value: "repeat" });
    else if (view.state === "extract") void handle(view);
  }

  function press(value: "yes" | "no" | "repeat" | "next" | "resume") {
    engine.current?.stopSpeaking();
    engine.current?.stopListening();
    void send({ type: "button", value });
  }
  function stop() {
    engine.current?.stopSpeaking();
    engine.current?.stopListening();
    void send({ type: "stop" });
  }
  function talkNow() {
    engine.current?.stopSpeaking();
    engine.current?.listen();
  }
  function chooseLang(l: "hi" | "kn") {
    engine.current?.stopSpeaking();
    void send({ type: "utterance", text: l === "hi" ? "हिंदी" : "ಕನ್ನಡ", lang: l });
  }

  async function onPhoto(jpeg: Blob, q: Quality) {
    setPhotoNote(`sharpness ${q.sharpness.toFixed(0)} · brightness ${q.brightness.toFixed(0)}`);
    if (!q.ok) return void send({ type: "photo_blurry" });
    const form = new FormData();
    form.append("image", jpeg, "page.jpg");
    void post(`/api/session/${id}/photo`, { method: "POST", body: form });
  }

  function pickSample(sampleId: string) {
    setAgentOpen(false);
    engine.current?.stopSpeaking();
    engine.current?.stopListening();
    void post(`/api/session/${id}/sample`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sampleId }),
    });
  }

  // The sentence being spoken right now (the last one once she stops), shown whole: the dock grows to fit it.
  const captionText = caption[Math.min(lineIdx, caption.length - 1)]?.display ?? "";

  useEffect(() => {
    if (view?.state === "proof" && !qr) {
      const url = `${window.location.origin}/r/${view.receiptToken}`;
      QRCode.toDataURL(url, { margin: 1, width: 420, color: { dark: "#1d1410", light: "#fffdf7" } }).then(setQr);
    }
  }, [view, qr]);

  // ─────────────────────────── render ───────────────────────────

  if (error && !view) return <Wall><p className="sheet px-6 py-8 text-xl font-bold text-vermilion">{error}</p></Wall>;
  if (!view || !config) return <Wall><Thumbprint size={64} color="#d7261e" /></Wall>;

  if (!started) {
    return (
      <Wall>
        <div className="w-full max-w-md">
          <div className="sheet pad isolate px-6 pb-7 pt-10 text-center">
            <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-vermilion text-sheet">
              <Thumbprint size={64} />
            </div>
            <p className="font-display mt-5 text-[44px] leading-[1.05] text-vermilion">अँगूठा बोले</p>
            <h1 className="mt-5 text-[30px] font-extrabold leading-tight">{UI.hi.handoff_title}</h1>
            <p className="mt-1 text-[22px] font-bold text-ink-soft">{UI.kn.handoff_title}</p>
            <p className="mx-auto mt-4 max-w-sm text-[18px] leading-relaxed text-ink-soft">{UI.hi.handoff_sub}</p>
          </div>
          <button
            onClick={begin}
            className="mt-8 flex min-h-[76px] w-full items-center justify-center gap-3 rounded-xl bg-vermilion px-6 text-[28px] font-extrabold text-sheet shadow-[0_10px_24px_-10px_rgba(120,20,10,.7)] active:translate-y-px"
          >
            <Play size={30} fill="currentColor" strokeWidth={0} aria-hidden />
            {UI.hi.start} · {UI.kn.start}
          </button>
        </div>
      </Wall>
    );
  }

  const stepIdx = STEPS.findIndex((s) => s.state === (STEP_OF[view.state] ?? view.state));
  const focusPoint = (caption.find((c) => c.focus && POINTS.includes(c.focus as PointId))?.focus as PointId | undefined) ?? view.points[view.pointIndex];
  const question = [...caption].reverse().find((c) => c.focus === "check");
  const terminal = TERMINAL.includes(view.state);

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Vermilion calendar header */}
      <header className="bg-vermilion text-sheet">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <BrandMark lang={lang} />
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-sheet px-2.5 py-1 text-[15px] font-extrabold text-vermilion">{lang === "hi" ? "हिंदी" : "ಕನ್ನಡ"}</span>
            <button
              onClick={() => setAgentOpen((o) => !o)}
              aria-expanded={agentOpen}
              aria-label="Agent tools"
              className="flex h-12 w-12 items-center justify-center rounded-md text-sheet/90 hover:bg-white/10"
            >
              <Ellipsis size={24} />
            </button>
          </div>
        </div>
        <div className="h-1.5 bg-gold" />
      </header>

      {/* Journey rail: each step sized to its share of the session */}
      <nav aria-label="progress" className="mx-auto w-full max-w-2xl px-4 pt-3">
        <ol className="flex gap-1">
          {STEPS.map((s, i) => (
            <li key={s.state} style={{ flexGrow: s.share }} className="min-w-0 basis-0" aria-current={i === stepIdx ? "step" : undefined}>
              <div className={`h-2.5 rounded-sm ${i < stepIdx ? "bg-ink/70" : i === stepIdx ? "bg-peacock" : "bg-ink/15"}`} />
              <span className="sr-only">{s[lang]}</span>
            </li>
          ))}
        </ol>
        {stepIdx >= 0 && (
          <p className="mt-1.5 text-[15px] font-extrabold text-ink">
            {STEPS[stepIdx][lang]}
            {view.state === "explain" && view.points[view.pointIndex] && <> · {termShort(lang, view.points[view.pointIndex])}</>}{" "}
            <span className="num font-bold text-ink/75">· {stepIdx + 1}/{STEPS.length}</span>
          </p>
        )}
      </nav>

      {agentOpen && (
        <div className="mx-auto mt-3 w-full max-w-2xl px-4">
          <div className="sheet px-5 pb-4 pt-7 text-[15px]">
            <p className="font-bold">Agent tools · every action is logged in the proof</p>
            {view.state === "photo" && (
              <div className="mt-3">
                <p className="text-ink-soft">Use a built-in sample document instead of a photo:</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SAMPLES.map((s) => (
                    <button key={s.id} onClick={() => pickSample(s.id)} title={s.purpose} className="min-h-12 rounded-md border-2 border-peacock px-3 font-semibold text-peacock">
                      {s.id}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="mt-3 text-ink-soft">
              Session {view.id} · {view.state}
              {view.extraction && ` · read by ${view.extraction.model}${view.extraction.disagreements.length ? ` · unverified: ${view.extraction.disagreements.join(", ")}` : ""}`}
            </p>
            {photoNote && <p className="text-ink-soft">Last photo: {photoNote}</p>}
            <a className="mt-2 inline-flex min-h-12 items-center gap-2 font-bold text-peacock underline" href={`/api/proof/${view.id}`} target="_blank">
              <FileText size={18} /> Proof PDF
            </a>
          </div>
        </div>
      )}

      {error && (
        <div className="mx-auto mt-3 w-full max-w-2xl px-4">
          <button role="alert" onClick={() => setError(null)} className="flex w-full items-start gap-2 rounded-md border-2 border-vermilion bg-sheet px-4 py-3 text-left font-semibold text-vermilion">
            <X size={20} className="mt-0.5 shrink-0" /> {error}
          </button>
        </div>
      )}

      <main className={`mx-auto w-full max-w-2xl flex-1 px-4 ${view.state === "explain" ? "pt-3" : "pt-5"} ${terminal ? "pb-10" : "pb-[17rem]"}`}>
        {view.state === "start" && (
          <div className="sheet px-5 pb-6 pt-9">
            <h2 className="text-center text-[26px] font-extrabold leading-snug">{UI.hi.choose_lang}</h2>
            <p className="text-center text-[18px] font-bold text-ink-soft">{UI.kn.choose_lang}</p>
            <div className="mt-6 grid grid-cols-2 gap-4">
              {(["hi", "kn"] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => chooseLang(l)}
                  className="font-display min-h-28 rounded-lg border-[3px] border-vermilion bg-sheet text-[40px] text-vermilion active:bg-vermilion active:text-sheet"
                >
                  {l === "hi" ? "हिंदी" : "ಕನ್ನಡ"}
                </button>
              ))}
            </div>
          </div>
        )}

        {view.state === "photo" && view.photoStage === "capture" && <Camera lang={lang} busy={busy} onPhoto={onPhoto} />}

        {view.state === "photo" && view.photoStage === "more" && (
          <div className="sheet pad isolate px-5 pb-8 pt-10 text-center">
            <FileText size={72} strokeWidth={1.6} className="mx-auto text-vermilion" aria-hidden />
            <p className="font-display num mt-3 text-[64px] leading-none text-vermilion">{view.pages}</p>
            <p className="text-[20px] font-bold text-ink-soft">{t.pages}</p>
            <p className="mt-5 text-[28px] font-extrabold">{t.more_pages}</p>
          </div>
        )}

        {view.state === "extract" && (
          <div className="sheet pad isolate px-5 pb-7 pt-10 text-center">
            <div className="relative mx-auto w-56 overflow-hidden rounded border-2 border-gold-soft bg-sheet-shade" style={{ aspectRatio: "3/4" }}>
              {view.pageNames[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/files/${view.id}/${view.pageNames[0]}`} alt="" className="h-full w-full object-cover object-top" />
              )}
              <div className="scanline" />
            </div>
            <p className="mt-6 text-[28px] font-extrabold">{t.reading}</p>
            <p className="mt-1 text-[17px] font-semibold text-ink-soft">{t.reading_sub}</p>
          </div>
        )}

        {view.state === "explain" && view.facts && (
          <div className="relative">
            <div className="mb-3">
              <TermMarks lang={lang} current={view.pointIndex} done={view.pointIndex} compact />
            </div>
            {/* The next sheet waits underneath; the current one tears off on "understood". */}
            <div key={focusPoint} className="settle">
              <PointSheet point={focusPoint} facts={view.facts} calc={view.calc} lang={lang} />
            </div>
            {tearing && tearing !== focusPoint && (
              <div className="tearing absolute inset-x-0 top-[48px] z-10">
                <PointSheet point={tearing} facts={view.facts} calc={view.calc} lang={lang} pad={false} />
              </div>
            )}
          </div>
        )}

        {view.state === "check" && (
          <div className="sheet pad isolate px-5 pb-7 pt-9">
            <div className="flex items-center justify-between">
              <p className="font-display text-[26px] text-vermilion">
                {t.check_title} <span className="num">{view.checkIndex + 1}</span>
                <span className="num font-sans text-[18px] font-bold text-ink-soft"> / {view.checks.length}</span>
              </p>
              <ol className="flex gap-2" aria-label="check progress">
                {view.checks.map((c, i) => (
                  <li
                    key={c.id}
                    className={`h-4 w-4 rounded-full border-2 ${c.passed ? "border-leaf bg-leaf" : i === view.checkIndex ? "border-peacock bg-peacock" : "border-ink/30"}`}
                  />
                ))}
              </ol>
            </div>
            <p className="font-display mt-6 text-[40px] leading-[1.15] text-ink">{question?.display ?? "…"}</p>
            <div className="sheet-rule mt-6 flex items-center gap-3 pt-4">
              <Thumbprint size={30} color="#0b5e7a" />
              <p className="text-[19px] font-bold text-peacock">{t.check_hint}</p>
            </div>
            {view.checks[view.checkIndex]?.attempts > 0 && (
              <p className="mt-3 text-[16px] font-bold text-vermilion">
                <RotateCcw size={16} className="mr-1 inline" aria-hidden />
                {lang === "hi" ? "एक बार और कोशिश" : "ಇನ್ನೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ"}
              </p>
            )}
          </div>
        )}

        {(view.state === "consent_proxy" || view.state === "consent" || view.state === "consent_confirm") && (
          <div className="sheet pad isolate px-5 pb-8 pt-10 text-center">
            <div className="mx-auto flex h-36 w-36 items-center justify-center rounded-full border-[3px] border-dashed border-peacock text-peacock">
              <Thumbprint size={88} />
            </div>
            <h2 className="font-display mt-6 text-[38px] leading-tight text-ink">
              {view.state === "consent_proxy" ? t.consent_proxy : view.state === "consent" ? t.consent_title : t.consent_confirm}
            </h2>
            {view.state === "consent" && <p className="mt-2 text-[20px] font-bold text-ink-soft">{t.consent_hint}</p>}
            {view.state === "consent_confirm" && heard && <p className="mt-3 text-[22px] font-semibold text-peacock">“{heard}”</p>}
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-leaf-soft px-4 py-1.5 text-[17px] font-bold text-leaf">
              <Check size={18} strokeWidth={3} aria-hidden />
              {lang === "hi" ? `${view.checks.length} में से ${view.checks.length} सवाल सही` : `${view.checks.length}ರಲ್ಲಿ ${view.checks.length} ಪ್ರಶ್ನೆ ಸರಿ`}
            </p>
          </div>
        )}

        {view.state === "proof" && (
          <div className="sheet pad isolate px-5 pb-7 pt-10 text-center">
            <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-peacock text-sheet">
              <Thumbprint size={68} inked />
            </div>
            <h2 className="font-display mt-5 text-[38px] leading-tight text-leaf">{t.done_title}</h2>
            {view.consent.name && <p className="mt-1 text-[24px] font-extrabold">{view.consent.name}</p>}
            {view.consent.at && <p className="num text-[16px] font-semibold text-ink-soft">{new Date(view.consent.at).toLocaleString("en-IN")}</p>}
            {qr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={t.receipt} className="mx-auto mt-6 w-60 rounded border-2 border-gold-soft" />
            )}
            <p className="font-display mt-3 text-[28px] text-vermilion">{t.receipt}</p>
            <p className="text-[17px] font-semibold text-ink-soft">{t.receipt_hint}</p>
            <a
              href={`/r/${view.receiptToken}`}
              target="_blank"
              className="mt-6 flex min-h-16 w-full items-center justify-center gap-3 rounded-lg bg-peacock text-[22px] font-extrabold text-sheet shadow-[0_8px_18px_-10px_rgba(7,71,93,.9)]"
            >
              <ReceiptText size={26} strokeWidth={2.4} aria-hidden /> {lang === "hi" ? "रसीद खोलिए" : "ರಸೀದಿ ತೆರೆಯಿರಿ"}
            </a>
          </div>
        )}

        {view.state === "needs_human" && (
          <Outcome icon={<UserRound size={64} strokeWidth={1.8} />} title={t.needs_human_title} sub={t.needs_human_sub} tone="vermilion" id={view.id} />
        )}
        {view.state === "declined" && (
          <Outcome icon={<Handshake size={64} strokeWidth={1.8} />} title={t.declined_title} sub={t.declined_sub} tone="peacock" id={view.id} />
        )}
      </main>

      {/* Peacock voice dock */}
      {!terminal && (
        <div className="dock fixed inset-x-0 bottom-0 z-20 bg-peacock text-sheet shadow-[0_-12px_30px_-14px_rgba(7,71,93,.8)]">
          <div className="h-1.5 bg-gold" />
          <div className="mx-auto max-w-2xl px-4 pb-5 pt-4">
            <div className="flex items-start gap-4">
              <ThumbMic status={status} paused={view.paused} onClick={talkNow} label={t.tap_to_talk} />
              <div className="min-w-0 flex-1" aria-live="polite">
                <p className="text-[14px] font-bold text-sheet/75">{view.paused ? t.paused : status === "idle" ? t.tap_to_talk : t[status]}</p>
                <p className={`mt-0.5 font-semibold leading-snug ${captionText.length > 95 ? "text-[19px]" : "text-[21px]"}`}>
                  {captionText}
                </p>
                {heard && <p className="mt-1 truncate text-[16px] font-semibold text-marigold-soft">“{heard}”</p>}
              </div>
            </div>

            {(view.buttons || view.state === "consent_confirm" || (view.state === "photo" && view.photoStage === "more")) && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <DockButton onClick={() => press("yes")} primary icon={<Check size={28} strokeWidth={3} />}>{t.yes}</DockButton>
                <DockButton onClick={() => press("no")} icon={<X size={28} strokeWidth={3} />}>{t.no}</DockButton>
              </div>
            )}

            {view.state === "explain" && !view.buttons && (
              <div className="mt-4 grid grid-cols-[repeat(3,56px)_minmax(0,1fr)] gap-2">
                <IconButton onClick={() => (view.paused ? press("resume") : stop())} label={view.paused ? t.resume : t.pause}>
                  {view.paused ? <Play size={24} fill="currentColor" strokeWidth={0} /> : <Pause size={24} fill="currentColor" strokeWidth={0} />}
                </IconButton>
                <IconButton onClick={() => press("repeat")} label={t.repeat}>
                  <RotateCcw size={25} strokeWidth={2.6} />
                </IconButton>
                <IconButton onClick={() => press("no")} label={t.not_understood}>
                  <CircleHelp size={26} strokeWidth={2.4} />
                </IconButton>
                <DockButton onClick={() => press("yes")} primary icon={<Check size={26} strokeWidth={3} />}>{t.understood}</DockButton>
              </div>
            )}

            {view.state === "check" && !view.buttons && (
              <div className="mt-4 grid grid-cols-1">
                <DockButton onClick={() => press("repeat")} icon={<RotateCcw size={22} strokeWidth={2.6} />}>{t.repeat}</DockButton>
              </div>
            )}

            {view.paused && view.state !== "explain" && (
              <div className="mt-4 grid grid-cols-1">
                <DockButton onClick={() => press("resume")} primary icon={<Play size={24} fill="currentColor" strokeWidth={0} />}>{t.resume}</DockButton>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Wall({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center px-5 py-10">{children}</div>;
}

/** The thumbprint is the mic. Rings spread while she speaks; a marigold ring breathes while listening. */
function ThumbMic({ status, paused, onClick, label }: { status: EngineStatus; paused: boolean; onClick: () => void; label: string }) {
  const listening = status === "listening" || status === "hearing";
  return (
    <button onClick={onClick} aria-label={label} className="relative mt-0.5 h-[76px] w-[76px] shrink-0 rounded-full">
      {status === "speaking" && (
        <>
          <span className="ring absolute inset-0 rounded-full border-2 border-sheet" />
          <span className="ring ring-2 absolute inset-0 rounded-full border-2 border-sheet" />
        </>
      )}
      {listening && <span className="breathe absolute -inset-1.5 rounded-full border-4 border-marigold" />}
      <span
        className={`relative flex h-[76px] w-[76px] items-center justify-center rounded-full ${
          listening ? "bg-marigold text-ink" : status === "thinking" ? "bg-sheet/90 text-peacock" : "bg-sheet text-peacock"
        } ${paused ? "opacity-60" : ""}`}
      >
        <Thumbprint size={44} />
      </span>
    </button>
  );
}

function DockButton({ onClick, children, icon, primary }: { onClick: () => void; children: React.ReactNode; icon: React.ReactNode; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-16 items-center justify-center gap-2 rounded-lg px-3 text-[22px] font-extrabold active:translate-y-px ${
        primary ? "bg-marigold text-ink shadow-[0_6px_14px_-8px_rgba(0,0,0,.6)]" : "border-2 border-sheet/80 text-sheet"
      }`}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  );
}

function IconButton({ onClick, children, label }: { onClick: () => void; children: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="flex min-h-16 items-center justify-center rounded-lg border-2 border-sheet/50 text-sheet active:bg-white/10">
      {children}
    </button>
  );
}

function Outcome({ icon, title, sub, tone, id }: { icon: React.ReactNode; title: string; sub: string; tone: "vermilion" | "peacock"; id: string }) {
  return (
    <div className="sheet pad isolate px-6 pb-8 pt-11 text-center">
      <div className={`mx-auto flex h-32 w-32 items-center justify-center rounded-full ${tone === "vermilion" ? "bg-vermilion" : "bg-peacock"} text-sheet`}>{icon}</div>
      <h2 className={`font-display mt-6 text-[40px] leading-tight ${tone === "vermilion" ? "text-vermilion" : "text-peacock"}`}>{title}</h2>
      <p className="mx-auto mt-3 max-w-sm text-[22px] font-semibold leading-snug text-ink">{sub}</p>
      <a href={`/api/proof/${id}`} target="_blank" className="mt-7 inline-flex min-h-12 items-center gap-2 font-bold text-peacock underline">
        <FileText size={18} /> Session record (PDF)
      </a>
    </div>
  );
}
