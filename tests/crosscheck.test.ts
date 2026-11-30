import { describe, expect, it } from "vitest";
import { crossCheck } from "@/lib/llm/extract";
import { sampleById } from "@/lib/demo/samples";
import { redact } from "@/lib/redact";
import type { KfsFacts } from "@/lib/types";

/** Simulate pass A output from known-good facts. */
function passA(facts: KfsFacts) {
  return Object.fromEntries(
    Object.entries(facts).map(([k, f]) => [
      k,
      { status: f.status === "found" ? "found" : "not_found", value: f.value, source_line: f.source_line, explain_hi: f.explain?.hi ?? null, explain_kn: f.explain?.kn ?? null },
    ]),
  );
}
const transcriptOf = (id: string) => sampleById(id)!.lines.map((l) => `${l.label}: ${l.value}`);

describe("two-pass cross-check", () => {
  it("agreeing reads → everything verified", () => {
    const doc = sampleById("kfs-main")!;
    const { facts, disagreements } = crossCheck(passA(doc.facts), transcriptOf("kfs-main"), true);
    expect(disagreements).toEqual([]);
    expect(facts.emi_amount).toMatchObject({ status: "found", value: 4850 });
    expect(facts.other_charges).toMatchObject({ status: "found", value: 0 });
  });

  it("pass A misreads a digit → unverified (never spoken)", () => {
    const doc = sampleById("kfs-main")!;
    const a = passA(doc.facts);
    (a.emi_amount as { value: number }).value = 4350; // misread 8 as 3
    const { facts, disagreements } = crossCheck(a, transcriptOf("kfs-main"), true);
    expect(facts.emi_amount.status).toBe("unverified");
    expect(disagreements).toContain("emi_amount");
  });

  it("pass B cannot read a character → unverified", () => {
    const doc = sampleById("kfs-main")!;
    const t = transcriptOf("kfs-main").map((l) => (l.startsWith("Instalment (EMI)") ? "Instalment (EMI) amount: ₹4,8?0" : l));
    const { facts } = crossCheck(passA(doc.facts), t, true);
    expect(facts.emi_amount.status).toBe("unverified");
  });

  it("invented field with no matching line → unverified", () => {
    const doc = sampleById("kfs-missing-penalty")!;
    const a = passA(doc.facts);
    a.late_penalty_amount = { status: "found", value: 500, source_line: "Late payment penalty: ₹500", explain_hi: null, explain_kn: null };
    const { facts } = crossCheck(a, transcriptOf("kfs-missing-penalty"), true);
    expect(facts.late_penalty_amount.status).toBe("unverified");
  });

  it("explanations that smuggle in bare numbers are dropped", () => {
    const doc = sampleById("kfs-main")!;
    const a = passA(doc.facts);
    (a.late_penalty as { explain_hi: string }).explain_hi = "देर होने पर 600 रुपये जुर्माना";
    const { facts } = crossCheck(a, transcriptOf("kfs-main"), true);
    expect(facts.late_penalty.explain?.hi).toBeUndefined();
  });

  it("illegible page → numbers unverified", () => {
    const doc = sampleById("kfs-main")!;
    const { facts } = crossCheck(passA(doc.facts), transcriptOf("kfs-main"), false);
    expect(facts.loan_amount.status).toBe("unverified");
  });
});

describe("redaction", () => {
  it("masks Aadhaar, PAN, account and phone numbers but keeps amounts", () => {
    const r = redact("Aadhaar 1234 5678 9012, PAN ABCDE1234F, A/c 123456789012345, Mobile 9876543210, Loan ₹1,00,000");
    expect(r).toContain("XXXX XXXX 9012");
    expect(r).not.toContain("ABCDE1234F");
    expect(r).not.toContain("123456789012345");
    expect(r).not.toContain("9876543210");
    expect(r).toContain("₹1,00,000");
  });
});
