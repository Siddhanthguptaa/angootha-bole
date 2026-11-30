import { describe, expect, it } from "vitest";
import { annuityPayment, computeLoan, flatPayment, periodIrr } from "@/lib/money/calc";
import { makeFacts } from "./helpers";

describe("loan maths", () => {
  it("annuity payment matches the standard EMI formula", () => {
    // ₹1,00,000 at 12% p.a. reducing, 12 months → ₹8,884.88
    expect(annuityPayment(100000, 0.01, 12)).toBeCloseTo(8884.88, 1);
  });

  it("flat payment", () => {
    // ₹50,000 at 20% flat for 1 year, 12 instalments → (50000+10000)/12 = 5000
    expect(flatPayment(50000, 20, 12, 12)).toBeCloseTo(5000, 6);
  });

  it("IRR inverts the annuity", () => {
    const r = periodIrr(100000, annuityPayment(100000, 0.015, 24), 24);
    expect(r).toBeCloseTo(0.015, 6);
  });
});

describe("computeLoan", () => {
  it("cash in hand, total repay, total cost and APR from deductions", () => {
    const res = computeLoan(
      makeFacts({
        loan_amount: 50000,
        emi_amount: 4850,
        number_of_instalments: 12,
        instalment_frequency: "monthly",
        processing_fee: 1000,
        insurance_fee: 800,
        interest_rate: 26,
        interest_rate_type: "reducing",
        apr: 33.5,
      }),
    );
    expect(res.ok).toBe(true);
    expect(res.cash_in_hand).toBe(48200);
    expect(res.total_repay).toBe(58200);
    expect(res.total_cost).toBe(10000);
    expect(res.apr_computed).toBeGreaterThan(36); // deductions push APR above the headline
    expect(res.flags.map((f) => f.code)).toContain("apr_mismatch");
  });

  it("detects a flat rate dressed as a low rate", () => {
    // ₹40,000 at 20% flat, 12 monthly → EMI 4000. Real reducing rate ≈ 35%.
    const res = computeLoan(
      makeFacts({
        loan_amount: 40000,
        emi_amount: 4000,
        number_of_instalments: 12,
        instalment_frequency: "monthly",
        interest_rate: 20,
        interest_rate_type: "unknown",
        apr: 35.07,
      }),
    );
    const flat = res.flags.find((f) => f.code === "flat_rate");
    expect(flat).toBeDefined();
    expect(flat!.params.real_rate).toBeGreaterThan(34);
    expect(flat!.params.real_rate).toBeLessThan(36);
  });

  it("weekly microfinance loan", () => {
    // ₹30,000, 50 weekly instalments of ₹700, no fees → APR ≈ 28%
    const res = computeLoan(
      makeFacts({ loan_amount: 30000, emi_amount: 700, number_of_instalments: 50, instalment_frequency: "weekly" }),
    );
    expect(res.ok).toBe(true);
    expect(res.periods_per_year).toBe(52);
    expect(res.total_repay).toBe(35000);
    expect(res.flags.map((f) => f.code)).toContain("apr_missing");
  });

  it("refuses to compute when a needed number is unverified", () => {
    const facts = makeFacts({ loan_amount: 50000, number_of_instalments: 12, instalment_frequency: "monthly" });
    facts.emi_amount = { status: "unverified", value: 4850, source_line: "EMI: 4,8?0" };
    const res = computeLoan(facts);
    expect(res.ok).toBe(false);
    expect(res.missing).toContain("emi_amount");
  });

  it("an unverified fee blocks cash-in-hand instead of silently using 0", () => {
    const facts = makeFacts({
      loan_amount: 50000,
      emi_amount: 4850,
      number_of_instalments: 12,
      instalment_frequency: "monthly",
    });
    facts.processing_fee = { status: "unverified", value: 1000, source_line: "Processing fee ₹1,0?0" };
    expect(computeLoan(facts).missing).toContain("processing_fee");
  });
});
