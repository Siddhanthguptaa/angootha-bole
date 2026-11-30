// "Asli hisaab": deterministic loan arithmetic from the document's own numbers.
// Nothing here guesses: if an input is missing or unverified we say so.

import type { CalcFlag, CalcResult, FactKey, Frequency, KfsFacts } from "../types";

export const PERIODS_PER_YEAR: Record<Frequency, number> = { weekly: 52, fortnightly: 26, monthly: 12 };

function num(f: KfsFacts[FactKey]): number | undefined {
  return f.status === "found" && typeof f.value === "number" ? f.value : undefined;
}

/** Monthly/weekly instalment for a reducing-balance loan. rate = per-period decimal. */
export function annuityPayment(principal: number, ratePerPeriod: number, n: number): number {
  if (ratePerPeriod === 0) return principal / n;
  return (principal * ratePerPeriod) / (1 - Math.pow(1 + ratePerPeriod, -n));
}

/** Instalment for a flat-rate loan: interest on full principal for the whole tenure. */
export function flatPayment(principal: number, annualRatePct: number, n: number, periodsPerYear: number): number {
  const years = n / periodsPerYear;
  return (principal + principal * (annualRatePct / 100) * years) / n;
}

/**
 * Per-period IRR r such that  received = Σ_{k=1..n} payment / (1+r)^k.
 * Bisection: robust and dependency-free.
 */
export function periodIrr(received: number, payment: number, n: number): number {
  const pv = (r: number) => (r === 0 ? payment * n : (payment * (1 - Math.pow(1 + r, -n))) / r);
  if (payment * n <= received) return 0;
  let lo = 0;
  let hi = 1; // 100% per period is far beyond any real loan
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > received) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function computeLoan(facts: KfsFacts): CalcResult {
  const P = num(facts.loan_amount);
  const E = num(facts.emi_amount);
  const n = num(facts.number_of_instalments);
  const freqRaw = facts.instalment_frequency.status === "found" ? String(facts.instalment_frequency.value) : undefined;
  const freq = (freqRaw && freqRaw in PERIODS_PER_YEAR ? freqRaw : undefined) as Frequency | undefined;

  const missing: FactKey[] = [];
  if (P === undefined) missing.push("loan_amount");
  if (E === undefined) missing.push("emi_amount");
  if (n === undefined) missing.push("number_of_instalments");
  if (!freq) missing.push("instalment_frequency");
  // Unverified deductions block the cash-in-hand figure (we cannot say a wrong number).
  for (const k of ["processing_fee", "insurance_fee", "other_charges"] as const) {
    if (facts[k].status === "unverified") missing.push(k);
  }
  if (missing.length || P === undefined || E === undefined || n === undefined || !freq) {
    return { ok: false, missing, flags: [] };
  }

  const ppy = PERIODS_PER_YEAR[freq];
  const deductions = (num(facts.processing_fee) ?? 0) + (num(facts.insurance_fee) ?? 0) + (num(facts.other_charges) ?? 0);
  const cash = P - deductions;
  const totalRepay = E * n;
  const r = periodIrr(cash, E, n);
  const aprComputed = round2(r * ppy * 100);

  const flags: CalcFlag[] = [];
  const statedRate = num(facts.interest_rate);
  const rateType = facts.interest_rate_type.status === "found" ? String(facts.interest_rate_type.value) : "unknown";

  if (statedRate !== undefined) {
    const reducingE = annuityPayment(P, statedRate / 100 / ppy, n);
    const flatE = flatPayment(P, statedRate, n, ppy);
    const near = (a: number, b: number) => Math.abs(a - b) / b <= 0.02;
    if (near(E, flatE) && !near(E, reducingE)) {
      // The rate is a flat rate. The real (reducing-balance) cost is much higher.
      const realRate = round2(periodIrr(P, E, n) * ppy * 100);
      flags.push({ code: "flat_rate", params: { stated_rate: statedRate, real_rate: realRate } });
    } else if (!near(E, reducingE) && !near(E, flatE)) {
      flags.push({
        code: "emi_mismatch",
        params: { stated_rate: statedRate, emi: E, expected_emi: Math.round(rateType === "flat" ? flatE : reducingE) },
      });
    }
  }

  const statedApr = num(facts.apr);
  if (statedApr !== undefined) {
    if (Math.abs(statedApr - aprComputed) > 1) {
      flags.push({ code: "apr_mismatch", params: { stated_apr: statedApr, computed_apr: aprComputed } });
    }
  } else {
    flags.push({ code: "apr_missing", params: { computed_apr: aprComputed } });
  }

  if (deductions > 0 && deductions / P > 0.05) {
    flags.push({ code: "high_deductions", params: { deductions, loan_amount: P, cash_in_hand: cash } });
  }

  return {
    ok: true,
    missing: [],
    cash_in_hand: round2(cash),
    total_repay: round2(totalRepay),
    total_cost: round2(totalRepay - cash),
    deductions: round2(deductions),
    apr_computed: aprComputed,
    periods_per_year: ppy,
    flags,
  };
}
