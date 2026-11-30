// Shared domain types for Angootha Bole.

export type Lang = "hi" | "kn";

export type FieldStatus = "found" | "not_found" | "unverified";

export type Frequency = "weekly" | "fortnightly" | "monthly";

/** One fact pulled from the document. `value` is only trusted when status === "found". */
export interface Field<T = number | string> {
  status: FieldStatus;
  value: T | null;
  /** Exact line from the document the value came from (verbatim). */
  source_line: string | null;
  /** Why a field is unverified (for the proof + agent). */
  note?: string;
  /**
   * Plain-language explanation of a text clause, per language. Any number inside must be
   * written as {lit:N}; the renderer only speaks N if it appears in source_line.
   */
  explain?: Partial<Record<Lang, string>>;
}

export interface KfsFacts {
  lender_name: Field<string>;
  borrower_name: Field<string>;
  loan_amount: Field<number>; // INR
  interest_rate: Field<number>; // percent per annum as stated
  interest_rate_type: Field<string>; // "flat" | "reducing" | "unknown"
  apr: Field<number>; // percent, as stated in document
  emi_amount: Field<number>; // INR per instalment
  number_of_instalments: Field<number>;
  instalment_frequency: Field<string>; // Frequency
  processing_fee: Field<number>; // INR deducted upfront
  insurance_fee: Field<number>; // INR deducted upfront
  other_charges: Field<number>; // INR deducted upfront
  late_penalty: Field<string>; // text, e.g. "₹500 per missed instalment"
  late_penalty_amount: Field<number>; // INR if a flat amount is stated
  default_consequence: Field<string>;
  collateral: Field<string>; // "none" or description
  cooling_off: Field<string>;
  grievance_contact: Field<string>;
}

export type FactKey = keyof KfsFacts;

export const NUMERIC_KEYS: FactKey[] = [
  "loan_amount",
  "interest_rate",
  "apr",
  "emi_amount",
  "number_of_instalments",
  "processing_fee",
  "insurance_fee",
  "other_charges",
  "late_penalty_amount",
];

export interface CalcFlag {
  code: "emi_mismatch" | "flat_rate" | "apr_mismatch" | "high_deductions" | "apr_missing";
  /** Numbers referenced by the spoken template for this flag. */
  params: Record<string, number>;
}

export interface CalcResult {
  ok: boolean;
  /** Why we could not compute (missing/unverified inputs). */
  missing: FactKey[];
  cash_in_hand?: number;
  total_repay?: number;
  total_cost?: number;
  deductions?: number;
  apr_computed?: number; // percent, annualised from the actual cash flows
  periods_per_year?: number;
  flags: CalcFlag[];
}
