// Synthetic Key Facts Statements used for the demo, the eval harness and tests.
// The lender and borrower are fictional. Each sample has the document text (rendered to an
// image by scripts/make-samples.ts) and the facts a correct extraction must produce.

import { emptyFacts } from "../facts";
import type { FactKey, Field, KfsFacts } from "../types";

export interface SampleDoc {
  id: string;
  title: string;
  /** What this variant tests. */
  purpose: string;
  /** Rendering style for the generated image. */
  style: "clean" | "photo" | "blurry";
  lines: { label: string; value: string }[];
  facts: KfsFacts;
}

type Spec = Partial<Record<FactKey, Omit<Field, "status"> & { status?: Field["status"] }>>;

function facts(spec: Spec): KfsFacts {
  const f = emptyFacts();
  for (const [k, v] of Object.entries(spec)) {
    (f as unknown as Record<string, Field>)[k] = { status: "found", ...v } as Field;
  }
  return f;
}

const LATE = "₹500 per instalment delayed beyond 7 days";
const DEFAULT =
  "If 3 consecutive instalments are missed, the loan will be declared in default, reported to credit bureaus (CIBIL), and recovery proceedings may be initiated.";

const lateExplain = {
  hi: "अगर किस्त {lit:7} दिन से ज़्यादा देर से दी, तो हर किस्त पर {lit:500:rupees} जुर्माना लगेगा।",
  kn: "ಕಂತು {lit:7} ದಿನಕ್ಕಿಂತ ಹೆಚ್ಚು ತಡವಾದರೆ, ಪ್ರತಿ ಕಂತಿಗೆ {lit:500:rupees} ದಂಡ ಬೀಳುತ್ತದೆ.",
};
const defaultExplain = {
  hi: "लगातार {lit:3} किस्तें छूट गईं, तो लोन डिफ़ॉल्ट माना जाएगा। आपका नाम क्रेडिट ब्यूरो, यानी सिबिल, को भेजा जाएगा, और वसूली की कार्रवाई हो सकती है।",
  kn: "ಸತತ {lit:3} ಕಂತುಗಳು ತಪ್ಪಿದರೆ, ಸಾಲವನ್ನು ಡೀಫಾಲ್ಟ್ ಎಂದು ಪರಿಗಣಿಸಲಾಗುತ್ತದೆ. ನಿಮ್ಮ ಹೆಸರನ್ನು ಸಿಬಿಲ್‌ಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ, ಮತ್ತು ವಸೂಲಿ ಕ್ರಮ ಆಗಬಹುದು.",
};

const L = (label: string, value: string) => ({ label, value });

/** Main demo document: monthly, fees deducted upfront, APR understated (ignores fees). */
const main: SampleDoc = {
  id: "kfs-main",
  title: "Saathi Gramin Finance — Key Facts Statement",
  purpose: "Happy path; APR printed as 29% but fees push the real APR to ~36%",
  style: "clean",
  lines: [
    L("Lender", "Saathi Gramin Finance Pvt. Ltd. (SAMPLE)"),
    L("Borrower", "Sunita Devi"),
    L("Loan amount sanctioned", "₹50,000"),
    L("Rate of interest", "29% per annum (reducing balance)"),
    L("Annual Percentage Rate (APR)", "29%"),
    L("Instalment (EMI) amount", "₹4,850"),
    L("Number of instalments", "12"),
    L("Repayment frequency", "Monthly"),
    L("Processing fee (deducted from disbursal)", "₹1,000"),
    L("Insurance premium (deducted from disbursal)", "₹800"),
    L("Other charges", "Nil"),
    L("Late payment penalty", LATE),
    L("Consequence of default", DEFAULT),
    L("Collateral / security", "None (unsecured loan)"),
    L("Cooling-off period", "3 days from disbursal, without penalty"),
    L("Grievance redressal", "grievance@saathi-gramin.example"),
  ],
  facts: facts({
    lender_name: { value: "Saathi Gramin Finance Pvt. Ltd.", source_line: "Lender: Saathi Gramin Finance Pvt. Ltd. (SAMPLE)" },
    borrower_name: { value: "Sunita Devi", source_line: "Borrower: Sunita Devi" },
    loan_amount: { value: 50000, source_line: "Loan amount sanctioned: ₹50,000" },
    interest_rate: { value: 29, source_line: "Rate of interest: 29% per annum (reducing balance)" },
    interest_rate_type: { value: "reducing", source_line: "Rate of interest: 29% per annum (reducing balance)" },
    apr: { value: 29, source_line: "Annual Percentage Rate (APR): 29%" },
    emi_amount: { value: 4850, source_line: "Instalment (EMI) amount: ₹4,850" },
    number_of_instalments: { value: 12, source_line: "Number of instalments: 12" },
    instalment_frequency: { value: "monthly", source_line: "Repayment frequency: Monthly" },
    processing_fee: { value: 1000, source_line: "Processing fee (deducted from disbursal): ₹1,000" },
    insurance_fee: { value: 800, source_line: "Insurance premium (deducted from disbursal): ₹800" },
    other_charges: { value: 0, source_line: "Other charges: Nil" },
    late_penalty: { value: LATE, source_line: `Late payment penalty: ${LATE}`, explain: lateExplain },
    late_penalty_amount: { value: 500, source_line: `Late payment penalty: ${LATE}` },
    default_consequence: { value: DEFAULT, source_line: `Consequence of default: ${DEFAULT}`, explain: defaultExplain },
    collateral: { value: "None (unsecured loan)", source_line: "Collateral / security: None (unsecured loan)" },
    cooling_off: { value: "3 days from disbursal, without penalty", source_line: "Cooling-off period: 3 days from disbursal, without penalty" },
    grievance_contact: { value: "grievance@saathi-gramin.example", source_line: "Grievance redressal: grievance@saathi-gramin.example" },
  }),
};

function variant(base: SampleDoc, patch: Partial<SampleDoc> & { id: string; drop?: string[]; set?: Record<string, string>; factPatch?: Spec }): SampleDoc {
  const lines = base.lines
    .filter((l) => !patch.drop?.includes(l.label))
    .map((l) => (patch.set?.[l.label] !== undefined ? { ...l, value: patch.set[l.label] } : l));
  const f = structuredClone(base.facts);
  for (const [k, v] of Object.entries(patch.factPatch ?? {})) {
    (f as unknown as Record<string, Field>)[k] = { status: "found", ...v } as Field;
  }
  return { ...base, ...patch, lines, facts: f };
}

/** Weekly microfinance (JLG-style) loan, flat rate quoted as if it were the real rate. */
const weeklyFlat: SampleDoc = {
  id: "kfs-weekly-flat",
  title: "Saathi Gramin Finance — Key Facts Statement (Group loan)",
  purpose: "Weekly instalments; 20% FLAT rate hides a ~36% real rate; APR not printed",
  style: "photo",
  lines: [
    L("Lender", "Saathi Gramin Finance Pvt. Ltd. (SAMPLE)"),
    L("Borrower", "Lakshmamma K."),
    L("Loan amount sanctioned", "₹30,000"),
    L("Rate of interest", "20% per annum (flat)"),
    L("Instalment amount", "₹700"),
    L("Number of instalments", "52"),
    L("Repayment frequency", "Weekly"),
    L("Processing fee", "₹300"),
    L("Late payment penalty", "₹100 per delayed instalment"),
    L("Consequence of default", "Missed instalments will be recovered from the joint liability group and reported to credit bureaus."),
    L("Collateral / security", "None"),
  ],
  facts: facts({
    lender_name: { value: "Saathi Gramin Finance Pvt. Ltd.", source_line: "Lender: Saathi Gramin Finance Pvt. Ltd. (SAMPLE)" },
    borrower_name: { value: "Lakshmamma K.", source_line: "Borrower: Lakshmamma K." },
    loan_amount: { value: 30000, source_line: "Loan amount sanctioned: ₹30,000" },
    interest_rate: { value: 20, source_line: "Rate of interest: 20% per annum (flat)" },
    interest_rate_type: { value: "flat", source_line: "Rate of interest: 20% per annum (flat)" },
    emi_amount: { value: 700, source_line: "Instalment amount: ₹700" },
    number_of_instalments: { value: 52, source_line: "Number of instalments: 52" },
    instalment_frequency: { value: "weekly", source_line: "Repayment frequency: Weekly" },
    processing_fee: { value: 300, source_line: "Processing fee: ₹300" },
    late_penalty: {
      value: "₹100 per delayed instalment",
      source_line: "Late payment penalty: ₹100 per delayed instalment",
      explain: { hi: "हर देर वाली किस्त पर {lit:100:rupees} जुर्माना लगेगा।", kn: "ತಡವಾದ ಪ್ರತಿ ಕಂತಿಗೆ {lit:100:rupees} ದಂಡ." },
    },
    late_penalty_amount: { value: 100, source_line: "Late payment penalty: ₹100 per delayed instalment" },
    default_consequence: {
      value: "Missed instalments will be recovered from the joint liability group and reported to credit bureaus.",
      source_line: "Consequence of default: Missed instalments will be recovered from the joint liability group and reported to credit bureaus.",
      explain: {
        hi: "किस्तें छूटीं, तो पैसा आपके ग्रुप के बाकी सदस्यों से वसूला जाएगा, और आपका नाम क्रेडिट ब्यूरो को भेजा जाएगा।",
        kn: "ಕಂತುಗಳು ತಪ್ಪಿದರೆ, ಹಣವನ್ನು ನಿಮ್ಮ ಗುಂಪಿನ ಇತರ ಸದಸ್ಯರಿಂದ ವಸೂಲಿ ಮಾಡಲಾಗುತ್ತದೆ, ಮತ್ತು ನಿಮ್ಮ ಹೆಸರನ್ನು ಕ್ರೆಡಿಟ್ ಬ್ಯೂರೋಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.",
      },
    },
    collateral: { value: "None", source_line: "Collateral / security: None" },
  }),
};

const missingPenalty = variant(main, {
  id: "kfs-missing-penalty",
  title: main.title,
  purpose: "Late penalty line absent → app must say it is not written, never invent one",
  style: "clean",
  drop: ["Late payment penalty"],
  factPatch: {},
});
missingPenalty.facts.late_penalty = { status: "not_found", value: null, source_line: null };
missingPenalty.facts.late_penalty_amount = { status: "not_found", value: null, source_line: null };

const emiMismatch = variant(main, {
  id: "kfs-emi-mismatch",
  title: main.title,
  purpose: "EMI ₹5,200 does not match 29% reducing on ₹50,000 → emi_mismatch flag",
  style: "clean",
  set: { "Instalment (EMI) amount": "₹5,200" },
  factPatch: { emi_amount: { value: 5200, source_line: "Instalment (EMI) amount: ₹5,200" } },
});

const blurry = variant(main, {
  id: "kfs-blurry",
  title: main.title,
  purpose: "Low-quality photo → client quality gate should ask for a retake; extraction should mark unclear numbers unverified",
  style: "blurry",
});

export const SAMPLES: SampleDoc[] = [main, weeklyFlat, missingPenalty, emiMismatch, blurry];

export function sampleById(id: string): SampleDoc | undefined {
  return SAMPLES.find((s) => s.id === id);
}
