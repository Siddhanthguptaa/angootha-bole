import type { FactKey, Field, KfsFacts } from "./types";

export const FACT_KEYS: FactKey[] = [
  "lender_name",
  "borrower_name",
  "loan_amount",
  "interest_rate",
  "interest_rate_type",
  "apr",
  "emi_amount",
  "number_of_instalments",
  "instalment_frequency",
  "processing_fee",
  "insurance_fee",
  "other_charges",
  "late_penalty",
  "late_penalty_amount",
  "default_consequence",
  "collateral",
  "cooling_off",
  "grievance_contact",
];

export function emptyFacts(): KfsFacts {
  const f = {} as Record<FactKey, Field>;
  for (const k of FACT_KEYS) f[k] = { status: "not_found", value: null, source_line: null };
  return f as unknown as KfsFacts;
}

export function isFound(f: Field | undefined): boolean {
  return !!f && f.status === "found" && f.value !== null && f.value !== "";
}
