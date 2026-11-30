// The conversation state machine. Pure logic + injected "brain" (LLM) functions,
// so it runs the same with or without an API key, and is unit-testable.
//
// Hard rules enforced here (not by the LLM):
//  • Consent can only be recorded in consent_confirm, after all checks passed.
//  • A "theek hai" anywhere else never counts as consent.
//  • Every number spoken comes from extracted facts / calc via the slot renderer.

import { computeLoan } from "../money/calc";
import { render, slotTable, numbersOutsideSlots, type SlotValues } from "../speech/render";
import { parseNumbers } from "../speech/parse-number";
import type { CalcResult, FactKey, KfsFacts, Lang } from "../types";
import { isFound } from "../facts";
import { quickIntent, topicOf, langOfScript, type Intent } from "./intent";
import { FIELD_NAMES, FREQ_WORDS, PROMPTS, type PromptKey } from "./prompts";
import type { CheckItem, ExtractionMeta, PointId, Say, Session, State } from "./session";

export interface Brain {
  classify?(text: string, ctx: { state: State; lang: Lang; question?: string }): Promise<Intent | null>;
  answer?(q: { text: string; lang: Lang; facts: KfsFacts; calc: CalcResult | null }): Promise<
    { heard: string; template: string; cited: FactKey[]; answerable: boolean; advice?: boolean } | null
  >;
  gradeMeaning?(q: { question: string; expected: string; answer: string; lang: Lang }): Promise<boolean | null>;
  heardNumber?(text: string): Promise<number | null>;
}

export type FlowEvent =
  | { type: "begin" }
  | { type: "utterance"; text: string; lang?: Lang | null; audioId?: string }
  | { type: "silence" }
  | { type: "button"; value: "yes" | "no" | "repeat" | "next" | "resume" }
  | { type: "photo_ok"; pageId: string }
  | { type: "photo_blurry" }
  | { type: "photos_done" }
  | { type: "extracted"; facts: KfsFacts; meta?: ExtractionMeta }
  | { type: "extract_failed"; reason?: string }
  | { type: "stop" };

export interface StepResult {
  session: Session;
  say: Say[];
  listen: boolean;
}

const now = () => new Date().toISOString();

// ───────────────────────────── rendering helpers ─────────────────────────────

function slotsFor(s: Session, extra: SlotValues = {}): SlotValues {
  const freq =
    s.facts && isFound(s.facts.instalment_frequency)
      ? FREQ_WORDS[s.lang][String(s.facts.instalment_frequency.value)]
      : undefined;
  return slotTable(s.facts, s.calc, { freq, ...extra });
}

/** Render a prompt. Returns null if any slot lacks a trustworthy value. */
function line(s: Session, key: PromptKey, extra: SlotValues = {}, focus?: Say["focus"], lits: number[] = []): Say | null {
  const tpl = PROMPTS[s.lang][key];
  if (!tpl) return null;
  const r = render(tpl, slotsFor(s, extra), s.lang, lits);
  if (r.missing.length) return null;
  return { speak: r.speak, display: r.display, lang: s.lang, focus };
}

function must(s: Session, key: PromptKey, extra: SlotValues = {}, focus?: Say["focus"]): Say {
  const l = line(s, key, extra, focus);
  if (!l) throw new Error(`prompt ${key} has missing slots`);
  return l;
}

/** "Not written in this document" vs "could not read clearly". */
function missingFact(s: Session, key: FactKey, focus?: Say["focus"]): Say {
  const f = s.facts?.[key];
  const name = FIELD_NAMES[s.lang][key] ?? key;
  return must(s, f?.status === "unverified" ? "unverified" : "not_found", { name }, focus);
}

function sourceNumbers(s: Session, keys: FactKey[]): number[] {
  if (!s.facts) return [];
  return keys.flatMap((k) => (s.facts![k].source_line ? parseNumbers(s.facts![k].source_line!) : []));
}

/** Speak a text clause through its per-language explanation, with {lit:N} checked against its source line. */
function clause(s: Session, key: FactKey, focus: Say["focus"]): Say | null {
  const f = s.facts?.[key];
  if (!f || f.status !== "found") return null;
  const tpl = f.explain?.[s.lang];
  if (!tpl) return null;
  if (numbersOutsideSlots(tpl).length) return null; // a bare number slipped in: refuse
  const r = render(tpl, slotsFor(s), s.lang, sourceNumbers(s, [key]));
  if (r.missing.length) return null;
  return { speak: r.speak, display: r.display, lang: s.lang, focus };
}

function isNoCollateral(v: unknown): boolean {
  return typeof v === "string" && /^(none|nil|no|not applicable|n\/a|na|unsecured|कोई नहीं|ಇಲ್ಲ)\b/i.test(v.trim());
}

function pointSay(s: Session, p: PointId): Say[] {
  const out: Say[] = [];
  const push = (x: Say | null) => x && out.push(x);
  const f = s.facts!;
  switch (p) {
    case "amount": {
      push(line(s, "pt_amount", {}, p) ?? missingFact(s, "loan_amount", p));
      if (s.calc?.ok && (s.calc.deductions ?? 0) > 0) push(line(s, "pt_amount_ded", {}, p));
      else if (s.calc && !s.calc.ok) {
        for (const k of ["processing_fee", "insurance_fee", "other_charges"] as const)
          if (f[k].status === "unverified") push(missingFact(s, k, p));
      }
      break;
    }
    case "instalment": {
      const l = line(s, "pt_instalment", {}, p);
      if (l) push(l);
      else for (const k of ["emi_amount", "number_of_instalments", "instalment_frequency"] as const)
        if (!isFound(f[k])) push(missingFact(s, k, p));
      break;
    }
    case "total": {
      if (s.calc?.ok) {
        push(line(s, "pt_total", {}, p));
        push(line(s, "calc_note", {}, p));
      } else if (s.calc) {
        const k = s.calc.missing[0];
        if (k) push(missingFact(s, k, p));
      }
      break;
    }
    case "rate": {
      push(line(s, "pt_rate", {}, p) ?? missingFact(s, "interest_rate", p));
      if (isFound(f.apr)) push(line(s, "pt_apr", {}, p));
      for (const flag of s.calc?.flags ?? []) {
        if (flag.code === "high_deductions") continue; // covered by the amount point
        push(line(s, `flag_${flag.code}` as PromptKey, flag.params, p));
      }
      break;
    }
    case "penalty": {
      push(clause(s, "late_penalty", p) ?? line(s, "pt_penalty", {}, p) ?? missingFact(s, "late_penalty", p));
      break;
    }
    case "consequence": {
      push(clause(s, "default_consequence", p) ?? missingFact(s, "default_consequence", p));
      if (isFound(f.collateral) && isNoCollateral(f.collateral.value)) push(line(s, "collateral_none", {}, p));
      else push(clause(s, "collateral", p) ?? missingFact(s, "collateral", p));
      break;
    }
  }
  return out;
}

function summarySay(s: Session): Say[] {
  const keys: PromptKey[] = ["summary_intro", "sum_amount"];
  if (s.calc?.ok && (s.calc.deductions ?? 0) > 0) keys.push("sum_cash");
  keys.push("sum_emi", "sum_count", "sum_total", "sum_penalty");
  // In the summary we silently skip lines we cannot fill; the explain step names what is missing.
  return keys.map((k) => line(s, k)).filter((x): x is Say => !!x);
}

/** Everything the borrower heard, for replay on their receipt. */
export function receiptLines(s: Session): Say[] {
  if (!s.facts) return [];
  return [...summarySay(s), ...s.points.flatMap((p) => pointSay(s, p))];
}

function buildChecks(facts: KfsFacts): CheckItem[] {
  const c: CheckItem[] = [];
  const mk = (id: CheckItem["id"], point: PointId, kind: CheckItem["kind"], expectKey: FactKey): CheckItem => ({
    id, point, kind, expectKey, attempts: 0, answers: [], passed: null,
  });
  if (isFound(facts.emi_amount)) c.push(mk("emi", "instalment", "number", "emi_amount"));
  if (isFound(facts.number_of_instalments)) c.push(mk("count", "instalment", "number", "number_of_instalments"));
  if (isFound(facts.default_consequence)) c.push(mk("default", "consequence", "meaning", "default_consequence"));
  else if (isFound(facts.late_penalty_amount)) c.push(mk("penalty", "penalty", "number", "late_penalty_amount"));
  return c;
}

const CHECK_PROMPT: Record<CheckItem["id"], PromptKey> = { emi: "q_emi", count: "q_count", default: "q_default", penalty: "q_penalty" };

// ───────────────────────────── the machine ─────────────────────────────

export async function step(session: Session, ev: FlowEvent, brain: Brain = {}): Promise<StepResult> {
  const s: Session = structuredClone(session);
  const say: Say[] = [];
  const listen = true;
  const log = (type: string, detail?: string) => s.events.push({ at: now(), type, detail });
  const ask = (...lines: (Say | null)[]) => {
    const l = lines.filter((x): x is Say => !!x);
    say.push(...l);
    s.lastPrompt = l;
  };
  const tell = (...lines: (Say | null)[]) => say.push(...lines.filter((x): x is Say => !!x));

  if (ev.type === "utterance") {
    s.transcript.push({ at: now(), role: "user", state: s.state, text: ev.text, lang: ev.lang ?? undefined });
    s.counters.silence = 0;
  }

  // ── global events ──
  if (ev.type === "stop") {
    s.paused = true;
    tell(must(s, "stopped"));
    return finish();
  }
  if (ev.type === "button" && ev.value === "resume") {
    s.paused = false;
    s.counters.silence = 0;
    tell(must(s, "resumed"));
    say.push(...s.lastPrompt);
    return finish();
  }
  if (ev.type === "silence") {
    if (s.paused || !["start", "explain", "check", "consent_proxy", "consent", "consent_confirm", "photo"].includes(s.state)) {
      return finish(false);
    }
    s.counters.silence++;
    if (s.counters.silence >= 3) {
      s.paused = true;
      log("paused_silence");
      tell(must(s, "paused"));
      return finish(false);
    }
    tell(must(s, "silence_prompt"));
    if (s.counters.silence === 1) say.push(...s.lastPrompt);
    return finish();
  }

  // Map buttons to intents.
  let text = "";
  let intent: Intent | null = null;
  if (ev.type === "button") {
    intent = ev.value === "repeat" ? "repeat" : ev.value === "next" ? "next" : ev.value;
    text = ev.value;
    s.transcript.push({ at: now(), role: "user", state: s.state, text: `[button: ${ev.value}]` });
  } else if (ev.type === "utterance") {
    // Trailing punctuation would double up with the template's own ("?।").
    text = ev.text.trim().replace(/[\s?।.!,]+$/u, "");
  }

  // Spoken stop words ("ruko", "band karo", "ek minute") pause in any state.
  if (ev.type === "utterance" && !s.paused && quickIntent(text) === "stop") {
    s.paused = true;
    s.transcript.at(-1)!.intent = "stop";
    tell(must(s, "stopped"));
    return finish();
  }

  // While paused, only "aage"/resume wakes us up.
  if (s.paused && ev.type === "utterance") {
    const i = quickIntent(text);
    if (i === "next" || i === "yes" || i === "repeat") {
      s.paused = false;
      tell(must(s, "resumed"));
      say.push(...s.lastPrompt);
    }
    return finish();
  }

  switch (s.state) {
    case "start":
      return onStart();
    case "photo":
      return onPhoto();
    case "extract":
      return onExtract();
    case "explain":
      return await onExplain();
    case "check":
      return await onCheck();
    case "consent_proxy":
      return onProxy();
    case "consent":
      return await onConsent();
    case "consent_confirm":
      return onConsentConfirm();
    default:
      return finish(false);
  }

  // ── state handlers ──

  function onStart(): StepResult {
    if (ev.type === "begin") {
      ask({ ...must(s, "greet") }, { ...line({ ...s, lang: "kn" }, "greet_kn_hint")! });
      return finish();
    }
    if (ev.type !== "utterance" && ev.type !== "button") return finish();
    const i = quickIntent(text, "language");
    const detected: Lang =
      i === "lang_kn" ? "kn" : i === "lang_hi" ? "hi" : (ev.type === "utterance" && ev.lang) || langOfScript(text) || "hi";
    s.lang = detected;
    log("language", detected);
    s.state = "photo";
    s.photoStage = "capture";
    tell(must(s, "lang_set"));
    ask(must(s, "photo_ask"));
    return finish(false);
  }

  function onPhoto(): StepResult {
    if (ev.type === "photo_blurry") {
      ask(must(s, "photo_blurry"));
      return finish(false);
    }
    if (ev.type === "photo_ok") {
      s.pages.push(ev.pageId);
      s.photoStage = "more";
      s.buttons = true;
      ask(must(s, "photo_more"));
      return finish();
    }
    const done = () => {
      s.state = "extract";
      s.buttons = false;
      tell(must(s, "extract_wait"));
      return finish(false);
    };
    if (ev.type === "photos_done") return done();
    if (s.photoStage === "more" && (ev.type === "utterance" || ev.type === "button")) {
      const i = intent ?? quickIntent(text, "yesno");
      if (i === "yes") {
        s.photoStage = "capture";
        s.buttons = false;
        ask(must(s, "photo_next"));
        return finish(false);
      }
      if (i === "no") return done();
      return unclear();
    }
    return finish(false);
  }

  function onExtract(): StepResult {
    if (ev.type === "extract_failed") {
      log("extract_failed", ev.reason);
      s.state = "photo";
      s.photoStage = "capture";
      s.pages = [];
      ask(must(s, "extract_fail"));
      return finish(false);
    }
    if (ev.type !== "extracted") return finish(false);
    s.facts = ev.facts;
    s.calc = computeLoan(ev.facts);
    s.extraction = ev.meta;
    log("extracted", ev.meta ? `${ev.meta.model}, disagreements: ${ev.meta.disagreements.join(",") || "none"}` : undefined);
    s.points = ["amount", "instalment", "total", "rate", "penalty", "consequence"];
    s.pointIndex = 0;
    s.checks = buildChecks(ev.facts);
    s.checkIndex = 0;
    s.state = "explain";
    tell(...summarySay(s), must(s, "explain_intro"));
    ask(...pointSay(s, s.points[0]), must(s, "ask_understood"));
    return finish();
  }

  async function classify(context: Parameters<typeof quickIntent>[1] = "general"): Promise<Intent> {
    if (intent) return intent;
    const q = quickIntent(text, context);
    if (q) return q;
    if (brain.classify) {
      try {
        const b = await brain.classify(text, { state: s.state, lang: s.lang });
        if (b) return b;
      } catch (e) {
        log("brain_error", `classify: ${(e as Error).message}`);
      }
    }
    return context === "general" ? "question" : "unclear";
  }

  async function onExplain(): Promise<StepResult> {
    const i = await classify();
    noteIntent(i);
    if (i !== "unclear") s.counters.unclear = 0;
    const point = s.points[s.pointIndex];
    switch (i) {
      case "yes":
      case "next": {
        s.pointIndex++;
        if (s.pointIndex < s.points.length) {
          tell(must(s, "ok_next"));
          ask(...pointSay(s, s.points[s.pointIndex]), must(s, "ask_understood"));
          return finish();
        }
        return startChecks();
      }
      case "no":
      case "unsure":
        tell(must(s, "wrong_reexplain"));
        ask(...pointSay(s, point), must(s, "ask_understood"));
        return finish();
      case "repeat":
        say.push(...s.lastPrompt);
        return finish();
      case "advice":
        tell(must(s, "advice"));
        say.push(must(s, "ask_understood"));
        return finish();
      case "lang_hi":
      case "lang_kn":
        s.lang = i === "lang_kn" ? "kn" : "hi";
        log("language", s.lang);
        tell(must(s, "lang_set"));
        ask(...pointSay(s, point), must(s, "ask_understood"));
        return finish();
      case "unclear":
        return unclear();
      default:
        await answerQuestion();
        say.push(must(s, "ask_understood"));
        return finish();
    }
  }

  async function answerQuestion(): Promise<void> {
    const record = (topic: string | null, answered: boolean) => s.questionsAsked.push({ text, topic, answered });
    // 1) LLM path: grounded answer with slots, validated here.
    if (brain.answer && s.facts) {
      try {
        const a = await brain.answer({ text, lang: s.lang, facts: s.facts, calc: s.calc });
        if (a) {
          const userNums = new Set(parseNumbers(text));
          const heard = (parseNumbers(a.heard).every((n) => userNums.has(n)) ? a.heard : text).replace(/[\s?।.!,]+$/u, "");
          tell(must(s, "question_heard", { heard }));
          if (a.advice) {
            tell(must(s, "advice"));
            record("advice", true);
            return;
          }
          if (!a.answerable) {
            tell(must(s, "cannot_answer"));
            record(null, false);
            return;
          }
          const lits = sourceNumbers(s, a.cited);
          const rendered = numbersOutsideSlots(a.template).length ? null : render(a.template, slotsFor(s), s.lang, lits);
          if (rendered && !rendered.missing.length) {
            tell({ speak: rendered.speak, display: rendered.display, lang: s.lang });
            record(a.cited.join(","), true);
            return;
          }
          log("answer_rejected", rendered ? `missing ${rendered.missing.join(",")}` : "numbers outside slots");
        }
      } catch (e) {
        log("brain_error", `answer: ${(e as Error).message}`);
      }
    } else {
      tell(must(s, "question_heard", { heard: text }));
    }
    // 2) Deterministic fallback: route the question to the point that covers it.
    const topic = topicOf(text);
    const toPoint: Record<string, PointId> = {
      late_penalty: "penalty", collateral: "consequence", default_consequence: "consequence", cash: "amount",
      total: "total", interest_rate: "rate", emi_amount: "instalment", processing_fee: "amount", number_of_instalments: "instalment",
    };
    if (topic && toPoint[topic]) {
      tell(...pointSay(s, toPoint[topic]));
      record(topic, true);
    } else {
      tell(must(s, "cannot_answer"));
      record(null, false);
    }
  }

  function startChecks(): StepResult {
    if (!s.checks.length) {
      s.state = "needs_human";
      s.outcome = "needs_human";
      s.needsHumanReason = "key numbers could not be read";
      log("needs_human", s.needsHumanReason);
      tell(must(s, "needs_human"));
      return finish(false);
    }
    s.state = "check";
    s.checkIndex = 0;
    tell(must(s, "check_intro"));
    ask(must(s, CHECK_PROMPT[s.checks[0].id], {}, "check"));
    return finish();
  }

  async function onCheck(): Promise<StepResult> {
    const q = quickIntent(text);
    if (intent === "repeat" || q === "repeat") {
      say.push(...s.lastPrompt);
      return finish();
    }
    if (q === "unclear") return unclear();
    s.counters.unclear = 0;
    const c = s.checks[s.checkIndex];
    const correct = await grade(c);
    c.attempts++;
    c.answers.push({ text, correct, at: now() });
    s.transcript.at(-1)!.intent = correct ? "check_correct" : "check_wrong";
    tell(must(s, "heard", { heard: text }, "check"));
    if (correct) {
      c.passed = true;
      tell(must(s, "correct"));
      s.checkIndex++;
      if (s.checkIndex < s.checks.length) {
        ask(must(s, CHECK_PROMPT[s.checks[s.checkIndex].id], {}, "check"));
        return finish();
      }
      // All checks passed → consent may now be asked.
      s.state = "consent_proxy";
      ask(must(s, "consent_proxy_q", {}, "consent"));
      return finish();
    }
    if (c.attempts >= 2) {
      c.passed = false;
      s.state = "needs_human";
      s.outcome = "needs_human";
      s.needsHumanReason = `check failed twice: ${c.id}`;
      log("needs_human", s.needsHumanReason);
      tell(must(s, "needs_human"));
      return finish(false);
    }
    tell(must(s, "wrong_reexplain"), ...pointSay(s, c.point), must(s, "ask_again"));
    s.lastPrompt = [must(s, CHECK_PROMPT[c.id], {}, "check")];
    say.push(...s.lastPrompt);
    return finish();
  }

  async function grade(c: CheckItem): Promise<boolean> {
    if (intent === "yes" || intent === "no") return false; // a button is not an answer
    if (quickIntent(text) === "unsure") return false;
    const f = s.facts![c.expectKey];
    if (c.kind === "number") {
      const expected = Number(f.value);
      const tol = c.expectKey === "number_of_instalments" ? 0 : 1;
      let nums = parseNumbers(text);
      if (!nums.length && brain.heardNumber) {
        try {
          const n = await brain.heardNumber(text);
          if (n !== null) nums = [n];
        } catch (e) {
          log("brain_error", `heardNumber: ${(e as Error).message}`);
        }
      }
      return nums.some((n) => Math.abs(n - expected) <= tol);
    }
    // Meaning match for text clauses.
    const expected = [f.source_line, f.explain?.[s.lang]].filter(Boolean).join(" / ");
    if (brain.gradeMeaning) {
      try {
        const r = await brain.gradeMeaning({ question: PROMPTS[s.lang][CHECK_PROMPT[c.id]], expected, answer: text, lang: s.lang });
        if (r !== null) return r;
      } catch (e) {
        log("brain_error", `gradeMeaning: ${(e as Error).message}`);
      }
    }
    return offlineMeaning(text, expected);
  }

  function onProxy(): StepResult {
    const i = intent ?? quickIntent(text, "proxy");
    if (i === "unclear" || i === null) {
      if (i === null && text.length > 2) {
        // Free-form answer, e.g. "papa ke liye" without matching keywords → record verbatim.
        s.consent.proxy = "other";
        s.consent.proxyFor = text;
      } else return unclear();
    } else if (i === "self" || i === "yes") {
      s.consent.proxy = "self";
    } else {
      s.consent.proxy = "other";
      s.consent.proxyFor = text;
    }
    s.counters.unclear = 0;
    log("proxy", s.consent.proxy === "other" ? `on behalf of: ${s.consent.proxyFor}` : "self");
    s.state = "consent";
    ask(must(s, "consent_q", {}, "consent"));
    return finish();
  }

  async function onConsent(): Promise<StepResult> {
    if (intent === "repeat") {
      say.push(...s.lastPrompt);
      return finish();
    }
    let i: Intent | null = intent ? (intent === "yes" ? "yes" : "no") : consentIntent(text);
    if (i === null && brain.classify) {
      try {
        i = await brain.classify(text, { state: "consent", lang: s.lang, question: PROMPTS[s.lang].consent_q });
      } catch (e) {
        log("brain_error", `consent classify: ${(e as Error).message}`);
      }
    }
    if (i === "unclear") return unclear();
    if (i !== "yes") {
      // Hesitation, "pata nahi", no, or anything we can't read as a clear yes → nothing recorded.
      s.state = "declined";
      s.outcome = "declined";
      log("consent_not_given", text);
      tell(must(s, "consent_declined"));
      return finish(false);
    }
    const name = ev.type === "button" ? undefined : extractName(text);
    if (!name && !s.consent.askedName && ev.type !== "button") {
      s.consent.askedName = true;
      ask(must(s, "consent_name_missing", {}, "consent"));
      return finish();
    }
    s.consent.pending = { utterance: text, name, audioId: ev.type === "utterance" ? ev.audioId : undefined };
    s.state = "consent_confirm";
    ask(must(s, "consent_confirm", { heard: ev.type === "button" ? "✅" : text }, "consent"));
    return finish();
  }

  function onConsentConfirm(): StepResult {
    const i = intent ?? quickIntent(text, "yesno");
    if (i === "yes") {
      const p = s.consent.pending!;
      s.consent.recorded = { ...p, method: p.utterance === "yes" ? "button" : "voice", at: now() };
      s.consent.pending = undefined;
      s.state = "proof";
      s.outcome = "consented";
      log("consent_recorded", p.name ? `name: ${p.name}` : "name not stated");
      tell(must(s, "consent_recorded"), must(s, "proof_ready"));
      return finish(false);
    }
    if (i === "no") {
      s.consent.pending = undefined;
      s.state = "consent";
      ask(must(s, "consent_q", {}, "consent"));
      return finish();
    }
    if (i === "unsure") {
      s.state = "declined";
      s.outcome = "declined";
      log("consent_not_given", text);
      tell(must(s, "consent_declined"));
      return finish(false);
    }
    return unclear();
  }

  // ── shared ──

  function unclear(): StepResult {
    s.counters.unclear++;
    tell(must(s, "unclear"));
    if (s.counters.unclear >= 2) {
      s.buttons = true;
      tell(must(s, "buttons"));
    }
    say.push(...s.lastPrompt);
    return finish();
  }

  function noteIntent(i: Intent) {
    const last = s.transcript.at(-1);
    if (last && last.role === "user") last.intent = i;
  }

  function finish(l = listen): StepResult {
    for (const x of say) s.transcript.push({ at: now(), role: "app", state: s.state, text: x.display, lang: x.lang });
    s.updatedAt = now();
    return { session: s, say, listen: l && !["proof", "needs_human", "declined", "extract"].includes(s.state) };
  }
}

// ───────────────────────────── consent helpers ─────────────────────────────

const CONSENT_YES = ["सहमत", "sehmat", "sahmat", "agree", "ಒಪ್ಪುತ್ತೇನೆ", "ಒಪ್ಪಿಗೆ", "haan", "हाँ", "हां", "ठीक है", "theek hai", "thik hai", "ಹೌದು", "ಸರಿ", "yes"];
const CONSENT_BUT = ["लेकिन", "पर", "मगर", "lekin", "par", "magar", "but", "ಆದರೆ", "ಆದ್ರೆ"];

/** Strict consent reading. null = unclear, ask the LLM (or treat as not-consent). */
export function consentIntent(text: string): Intent | null {
  const q = quickIntent(text, "consent");
  if (q === "unsure" || q === "no" || q === "stop" || q === "unclear") return q;
  const t = ` ${text.toLowerCase().replace(/[.,!?।]/g, " ").replace(/\s+/g, " ").trim()} `;
  if (CONSENT_BUT.some((w) => t.includes(` ${w} `))) return null; // "haan, lekin…" is not a clear yes
  if (/(नहीं|nahi|nahin|ಇಲ್ಲ|not|असहमत|asahmat|disagree)/.test(t)) return "no";
  if (CONSENT_YES.some((w) => t.includes(w))) return "yes";
  return null;
}

const NAME_STOP = new Set([
  "सहमत", "हूँ", "हूं", "ठीक", "इन", "शर्तों", "हाँ", "हां", "sehmat", "hoon", "hun", "theek", "in", "sharton", "haan",
  "ಒಪ್ಪುತ್ತೇನೆ", "ಈ", "ಷರತ್ತುಗಳಿಗೆ", "ಹೌದು", "agree", "am", "i",
]);

export function extractName(text: string): string | undefined {
  const m = text.match(/(?:मैं|मै|main|mai|mein|ನಾನು|i am|my name is|मेरा नाम|mera naam)\s+([^\s,।.]+)(?:\s+([^\s,।.]+))?/i);
  if (!m) return undefined;
  const first = m[1];
  if (NAME_STOP.has(first.toLowerCase()) || first === "है" || first === "hai") {
    // "मेरा नाम है सुनीता"
    if (m[2] && !NAME_STOP.has(m[2].toLowerCase())) return m[2];
    return undefined;
  }
  return first;
}

/** Offline meaning check: the answer must mention at least one consequence concept the clause mentions. */
function offlineMeaning(answer: string, expected: string): boolean {
  const a = answer.toLowerCase();
  const e = expected.toLowerCase();
  const pairs: [string[], string[]][] = [
    [["penalty", "fine", "charge"], ["penalty", "जुर्माना", "jurmana", "ದಂಡ", "fine"]],
    [["interest"], ["ब्याज", "byaj", "interest", "ಬಡ್ಡಿ"]],
    [["credit", "cibil", "bureau"], ["cibil", "credit", "सिबिल", "क्रेडिट", "ಸಿಬಿಲ್", "score", "स्कोर"]],
    [["legal", "court", "arbitration"], ["legal", "कानूनी", "kanooni", "court", "कोर्ट", "केस", "case", "ಕಾನೂನು"]],
    [["recover", "recovery"], ["recovery", "वसूली", "vasooli", "ವಸೂಲಿ", "ghar aayenge", "घर आएँगे"]],
    [["collateral", "gold", "land", "property"], ["गिरवी", "girvi", "ज़मीन", "जमीन", "zameen", "सोना", "sona", "ಅಡಮಾನ", "ಚಿನ್ನ", "ಜಮೀನು"]],
  ];
  return pairs.some(([docWords, ansWords]) => docWords.some((w) => e.includes(w)) && ansWords.some((w) => a.includes(w)));
}

