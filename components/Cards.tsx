"use client";

import { AlarmClock, Calculator, CalendarDays, FileQuestion, FileText, House, Percent, TriangleAlert, Wallet, type LucideIcon } from "lucide-react";
import type { CalcResult, FactKey, Field, KfsFacts, Lang } from "@/lib/types";
import type { PointId } from "@/lib/flow/session";
import { displayValue, render, slotTable, speakValue } from "@/lib/speech/render";
import { parseNumbers } from "@/lib/speech/parse-number";
import { UI } from "./labels";

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const ok = (f?: Field) => f?.status === "found" && f.value !== null;

/** ₹ amount at calendar-numeral scale. The rupee sign is set smaller so the digits carry the weight. */
export function Amount({ value, size = 84, color = "text-vermilion" }: { value: number; size?: number; color?: string }) {
  return (
    <span className={`font-display num block leading-[0.95] ${color}`} style={{ fontSize: size }}>
      <span className="mr-1 align-[0.32em] font-sans text-[0.5em] font-bold">₹</span>
      {inr.format(value)}
    </span>
  );
}

/** Bundles of ₹10,000 and loose ₹500 notes: readable without reading. */
function NoteStack({ amount }: { amount: number }) {
  const bundles = Math.min(Math.floor(amount / 10000), 20);
  const notes = Math.min(Math.round((amount % 10000) / 500), 19);
  return (
    <div className="flex flex-wrap items-end gap-1.5" aria-hidden>
      {Array.from({ length: bundles }).map((_, i) => (
        <svg key={`b${i}`} width="34" height="24" viewBox="0 0 34 24">
          <rect x="1" y="6" width="32" height="16" rx="2" fill="#a9d6b3" stroke="#1f7a3a" strokeWidth="1.5" />
          <rect x="1" y="2" width="32" height="16" rx="2" fill="#cdebd3" stroke="#1f7a3a" strokeWidth="1.5" />
          <rect x="14" y="2" width="6" height="16" fill="#f2a91b" />
        </svg>
      ))}
      {Array.from({ length: notes }).map((_, i) => (
        <svg key={`n${i}`} width="16" height="24" viewBox="0 0 16 24">
          <rect x="1" y="1" width="14" height="22" rx="2" fill="#d7dbe2" stroke="#6b7280" strokeWidth="1.5" />
        </svg>
      ))}
    </div>
  );
}

/** One circled date per instalment; the next one due is circled in peacock. */
function DateCircles({ n }: { n: number }) {
  const shown = Math.min(n, 60);
  const many = n > 24;
  return (
    <ol className={`grid gap-1.5 ${many ? "grid-cols-8" : "grid-cols-6"}`} aria-hidden>
      {Array.from({ length: shown }).map((_, i) => (
        <li
          key={i}
          className={`num flex aspect-square items-center justify-center rounded-full border-2 text-[15px] font-bold ${
            i === 0 ? "border-peacock bg-peacock text-sheet" : "border-peacock/45 text-peacock"
          }`}
        >
          {i + 1}
        </li>
      ))}
      {n > shown && <li className="col-span-2 self-center text-sm font-bold text-peacock">+{n - shown}</li>}
    </ol>
  );
}

/** The paper's own line, always visible: every number on the sheet can be checked against it. */
function Source({ field, lang }: { field?: Field; lang: Lang }) {
  if (!field?.source_line) return null;
  return (
    <figure className="sheet-rule mt-4 pt-3">
      <figcaption className="flex items-center gap-2 text-[14px] font-bold text-ink-soft">
        <FileText size={17} strokeWidth={2.3} className="text-gold" aria-hidden />
        {UI[lang].from_document}
      </figcaption>
      <blockquote lang="en" className="mt-1.5 rounded bg-sheet-shade px-3 py-2 text-[15px] leading-snug text-ink">“{field.source_line}”</blockquote>
    </figure>
  );
}

function Missing({ field, lang }: { field?: Field; lang: Lang }) {
  return (
    <div className="flex items-center gap-4 py-2">
      <FileQuestion size={64} strokeWidth={1.8} className="shrink-0 text-gold" aria-hidden />
      <p className="text-[20px] font-bold leading-snug text-ink">{field?.status === "unverified" ? UI[lang].unclear : UI[lang].not_written}</p>
    </div>
  );
}

function Words({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-[19px] font-semibold leading-snug text-ink-soft">{children}</p>;
}

export function Sheet({
  icon: Icon, label, children, pad = true, className = "",
}: { icon: LucideIcon; label: string; children: React.ReactNode; pad?: boolean; className?: string }) {
  return (
    <section className={`sheet ${pad ? "pad" : ""} isolate px-5 pb-5 pt-8 ${className}`}>
      <h3 className="flex items-center gap-2.5 text-vermilion">
        <Icon size={26} strokeWidth={2.4} aria-hidden />
        <span className="font-display text-[26px] leading-tight">{label}</span>
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function clauseText(f: Field | undefined, facts: KfsFacts, calc: CalcResult | null, lang: Lang): string | null {
  const tpl = f?.explain?.[lang];
  if (!f || !tpl) return null;
  const r = render(tpl, slotTable(facts, calc), lang, f.source_line ? parseNumbers(f.source_line) : []);
  return r.missing.length ? null : r.display;
}

const POINT_ICON: Record<PointId, LucideIcon> = {
  amount: Wallet, instalment: CalendarDays, total: Calculator, rate: Percent, penalty: AlarmClock, consequence: TriangleAlert,
};

export function PointSheet({
  point, facts, calc, lang, pad = true, className,
}: { point: PointId; facts: KfsFacts; calc: CalcResult | null; lang: Lang; pad?: boolean; className?: string }) {
  const t = UI[lang];
  const f = facts;
  const freq = ok(f.instalment_frequency) ? t[String(f.instalment_frequency.value)] ?? "" : "";
  const label: Record<PointId, string> = {
    amount: t.loan_amount, instalment: t.emi, total: t.total_repay, rate: t.interest, penalty: t.penalty, consequence: t.consequence,
  };
  const S = (children: React.ReactNode) => (
    <Sheet icon={POINT_ICON[point]} label={label[point]} pad={pad} className={className}>
      {children}
    </Sheet>
  );

  switch (point) {
    case "amount": {
      if (!ok(f.loan_amount)) return S(<Missing field={f.loan_amount} lang={lang} />);
      const P = Number(f.loan_amount.value);
      return S(
        <>
          <Amount value={P} />
          <Words>{speakValue(P, "rupees", lang)}</Words>
          <div className="mt-3"><NoteStack amount={P} /></div>
          {calc?.ok && (calc.deductions ?? 0) > 0 && (
            <dl className="sheet-rule mt-4 grid grid-cols-2 gap-3 pt-3">
              <div>
                <dt className="text-[15px] font-bold text-vermilion">− {t.deductions}</dt>
                <dd className="font-display num text-[34px] leading-tight text-vermilion">₹{inr.format(calc.deductions!)}</dd>
              </div>
              <div>
                <dt className="text-[15px] font-bold text-leaf">= {t.cash_in_hand}</dt>
                <dd className="font-display num text-[34px] leading-tight text-leaf">₹{inr.format(calc.cash_in_hand!)}</dd>
              </div>
            </dl>
          )}
          <Source field={f.loan_amount} lang={lang} />
        </>,
      );
    }
    case "instalment": {
      return S(
        <>
          {ok(f.emi_amount) ? <Amount value={Number(f.emi_amount.value)} /> : <Missing field={f.emi_amount} lang={lang} />}
          {ok(f.number_of_instalments) ? (
            <>
              <p className="font-display mt-1 text-[30px] leading-tight text-ink">
                {t.every} {freq} · <span className="num">{Number(f.number_of_instalments.value)}</span> {t.times}
              </p>
              {ok(f.emi_amount) && <Words>{speakValue(Number(f.emi_amount.value), "rupees", lang)}</Words>}
              <div className="mt-4"><DateCircles n={Number(f.number_of_instalments.value)} /></div>
            </>
          ) : (
            <Missing field={f.number_of_instalments} lang={lang} />
          )}
          <Source field={f.emi_amount} lang={lang} />
        </>,
      );
    }
    case "total": {
      if (!calc?.ok) return S(<Missing field={calc?.missing[0] ? f[calc.missing[0] as FactKey] : undefined} lang={lang} />);
      const share = (100 * calc.cash_in_hand!) / calc.total_repay!;
      return S(
        <>
          <Amount value={calc.total_repay!} />
          <Words>{speakValue(calc.total_repay!, "rupees", lang)}</Words>
          <div className="mt-4 space-y-2">
            <div className="flex items-center gap-3">
              <div className="h-5 rounded-sm bg-leaf" style={{ width: `${share}%` }} />
              <span className="num shrink-0 text-[15px] font-bold text-leaf">₹{inr.format(calc.cash_in_hand!)}</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-5 w-full rounded-sm bg-vermilion" />
            </div>
            <p className="text-[15px] font-semibold text-ink-soft">{t.got_vs_give}</p>
          </div>
          <p className="sheet-rule mt-4 pt-3 text-[18px] font-bold text-ink">{t.total_cost}</p>
          <Amount value={calc.total_cost!} size={52} />
          <p className="mt-1 text-[14px] font-semibold text-ink-soft">{t.calc_label}</p>
        </>,
      );
    }
    case "rate": {
      const flags = calc?.flags ?? [];
      const costFlag = flags.find((x) => x.code === "flat_rate" || x.code === "apr_mismatch" || x.code === "emi_mismatch");
      const real = costFlag?.code === "flat_rate" ? costFlag.params.real_rate : calc?.apr_computed;
      return S(
        <>
          {ok(f.interest_rate) ? (
            <p className="font-display num text-[84px] leading-[0.95] text-vermilion">
              {inr.format(Number(f.interest_rate.value))}
              <span className="font-sans text-[0.45em] font-bold">%</span>
            </p>
          ) : (
            <Missing field={f.interest_rate} lang={lang} />
          )}
          <p className="text-[19px] font-semibold text-ink-soft">
            {t.per_year}
            {ok(f.interest_rate_type) && f.interest_rate_type.value !== "unknown" && ` · ${t[String(f.interest_rate_type.value)] ?? ""}`}
            {ok(f.apr) && <> · APR <span className="num font-bold text-ink">{displayValue(Number(f.apr.value), "percent")}</span></>}
          </p>
          {calc?.ok && real !== undefined && (
            <div className={`mt-4 rounded-md border-[3px] px-4 py-3 ${costFlag ? "border-vermilion bg-vermilion text-sheet" : "border-peacock/40 text-peacock"}`}>
              <p className="flex items-center gap-2 text-[16px] font-bold">
                {costFlag && <TriangleAlert size={20} strokeWidth={2.6} aria-hidden />}
                {costFlag ? t.real_cost_warning : t.real_apr}
              </p>
              <p className="font-display num text-[44px] leading-none">≈ {displayValue(real, "percent")}</p>
              <p className="mt-1 text-[14px] font-semibold opacity-90">{t.calc_label}</p>
            </div>
          )}
          <Source field={f.interest_rate} lang={lang} />
        </>,
      );
    }
    case "penalty": {
      const text = clauseText(f.late_penalty, facts, calc, lang);
      if (!ok(f.late_penalty_amount) && !text) return S(<Missing field={f.late_penalty} lang={lang} />);
      return S(
        <>
          {ok(f.late_penalty_amount) && <Amount value={Number(f.late_penalty_amount.value)} />}
          {text && <p className="mt-2 text-[22px] font-semibold leading-snug text-ink">{text}</p>}
          <Source field={f.late_penalty} lang={lang} />
        </>,
      );
    }
    case "consequence": {
      const text = clauseText(f.default_consequence, facts, calc, lang);
      const collateral = clauseText(f.collateral, facts, calc, lang);
      const none = ok(f.collateral) && /^(none|nil|no\b|unsecured)/i.test(String(f.collateral.value));
      return S(
        <>
          {text ? <p className="text-[23px] font-semibold leading-snug text-ink">{text}</p> : <Missing field={f.default_consequence} lang={lang} />}
          <div className="sheet-rule mt-4 flex items-start gap-3 pt-3">
            <House size={28} strokeWidth={2.3} className={none ? "text-leaf" : "text-vermilion"} aria-hidden />
            <div>
              <p className="text-[15px] font-bold text-ink-soft">{t.collateral}</p>
              {none ? (
                <p className="font-display text-[30px] leading-tight text-leaf">{t.none}</p>
              ) : collateral ? (
                <p className="text-[20px] font-semibold text-ink">{collateral}</p>
              ) : (
                <p className="text-[18px] font-bold text-ink">{f.collateral.status === "unverified" ? t.unclear : t.not_written}</p>
              )}
            </div>
          </div>
          <Source field={f.default_consequence} lang={lang} />
        </>,
      );
    }
  }
}

export const POINT_ORDER: PointId[] = ["amount", "instalment", "total", "rate", "penalty", "consequence"];

const SHORT: Record<Lang, Record<PointId, string>> = {
  hi: { amount: "रकम", instalment: "किस्त", total: "कुल", rate: "ब्याज", penalty: "जुर्माना", consequence: "नतीजा" },
  kn: { amount: "ಮೊತ್ತ", instalment: "ಕಂತು", total: "ಒಟ್ಟು", rate: "ಬಡ್ಡಿ", penalty: "ದಂಡ", consequence: "ಪರಿಣಾಮ" },
};

/**
 * The family-calendar marking: terms already understood are struck through in vermilion pen,
 * the term being explained is circled in peacock.
 */
export function termShort(lang: Lang, p: PointId): string {
  return SHORT[lang][p];
}

/**
 * `compact`: icons only (the current term's name is spoken and shown in the step line), so the
 * sheet and its paper line stay in the first viewport. Full: icons with labels that wrap.
 */
export function TermMarks({ lang, current, done, compact = false }: { lang: Lang; current: number; done: number; compact?: boolean }) {
  return (
    <ol className={`grid grid-cols-6 ${compact ? "gap-0.5" : "gap-1"}`} aria-label="terms">
      {POINT_ORDER.map((p, i) => {
        const Icon = POINT_ICON[p];
        const isDone = i < done;
        const isNow = i === current && !isDone;
        return (
          <li key={p} aria-current={isNow ? "step" : undefined} className="flex flex-col items-center gap-1">
            <span
              className={`relative flex items-center justify-center rounded-full ${compact ? "h-9 w-9" : "h-11 w-11"} ${
                isNow ? "bg-sheet text-peacock ring-[3px] ring-peacock" : "text-ink/80"
              }`}
            >
              <Icon size={compact ? 19 : 22} strokeWidth={2.4} aria-hidden />
              {isDone && <span className="absolute left-1 right-1 top-1/2 h-[3px] -rotate-12 rounded-full bg-vermilion" aria-hidden />}
            </span>
            <span
              className={
                compact
                  ? "sr-only"
                  : `max-w-full break-words text-center text-[14px] font-bold leading-tight ${
                      isNow ? "text-ink" : isDone ? "text-ink/85 line-through decoration-vermilion decoration-2" : "text-ink/80"
                    }`
              }
            >
              {SHORT[lang][p]}
              {compact && isDone ? " ✓" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function AllSheets({ facts, calc, lang }: { facts: KfsFacts; calc: CalcResult | null; lang: Lang }) {
  return (
    <div className="grid gap-7 sm:grid-cols-2">
      {POINT_ORDER.map((p) => (
        <PointSheet key={p} point={p} facts={facts} calc={calc} lang={lang} pad={false} />
      ))}
    </div>
  );
}
