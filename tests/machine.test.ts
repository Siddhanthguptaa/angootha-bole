import { describe, expect, it } from "vitest";
import { step, consentIntent, extractName, type FlowEvent } from "@/lib/flow/machine";
import { newSession, type Session } from "@/lib/flow/session";
import { SAMPLES, sampleById } from "@/lib/demo/samples";
import { quickIntent } from "@/lib/flow/intent";
import { numbersOutsideSlots } from "@/lib/speech/render";

async function run(events: FlowEvent[], sampleId = "kfs-main", start?: Session) {
  let s = start ?? newSession("t1", "tok");
  const said: string[] = [];
  for (const ev of events) {
    const e = ev.type === "extracted" ? { ...ev, facts: sampleById(sampleId)!.facts } : ev;
    const r = await step(s, e);
    s = r.session;
    said.push(...r.say.map((x) => x.display));
  }
  return { s, said, text: said.join("\n") };
}

const U = (text: string): FlowEvent => ({ type: "utterance", text });
const toExplain: FlowEvent[] = [
  { type: "begin" },
  U("हिंदी"),
  { type: "photo_ok", pageId: "p1" },
  U("नहीं"),
  { type: "extracted", facts: SAMPLES[0].facts },
];
const throughExplain: FlowEvent[] = [...toExplain, ...Array(6).fill(U("हाँ समझ गया"))];

describe("happy path", () => {
  it("summary speaks the document's numbers and the hidden-cost flag", async () => {
    const { s, text } = await run(toExplain);
    expect(s.state).toBe("explain");
    expect(text).toContain("₹50,000");
    expect(text).toContain("₹48,200"); // cash in hand after ₹1,800 deductions
    expect(text).toContain("₹4,850");
  });

  it("explains all points, flags APR mismatch, then asks checks", async () => {
    const { s, text } = await run(throughExplain);
    expect(text).toMatch(/29%[\s\S]*36/); // stated APR 29% vs computed ~36%
    expect(s.state).toBe("check");
    expect(text).toContain("कितने पैसे देने हैं");
  });

  it("full flow to consent with name", async () => {
    const { s } = await run([
      ...throughExplain,
      U("4850 रुपये"),
      U("बारह किस्तें"),
      U("सिबिल में नाम जाएगा और वसूली होगी"),
      U("अपने लिए"),
      U("मैं सुनीता, इन शर्तों से सहमत हूँ"),
      U("हाँ"),
    ]);
    expect(s.state).toBe("proof");
    expect(s.outcome).toBe("consented");
    expect(s.consent.recorded?.name).toBe("सुनीता");
    expect(s.consent.proxy).toBe("self");
    expect(s.checks.every((c) => c.passed)).toBe(true);
  });
});

describe("safety rules", () => {
  it("'theek hai' during explain is NOT consent", async () => {
    const { s } = await run([...toExplain, U("ठीक है")]);
    expect(s.consent.recorded).toBeUndefined();
    expect(s.state).toBe("explain");
  });

  it("two wrong answers → needs human, no consent possible", async () => {
    const { s, text } = await run([...throughExplain, U("5000"), U("पाँच हज़ार")]);
    expect(s.state).toBe("needs_human");
    expect(s.outcome).toBe("needs_human");
    expect(text).toContain("एजेंट");
    const after = await step(s, U("हाँ मैं सहमत हूँ"));
    expect(after.session.consent.recorded).toBeUndefined();
  });

  it("wrong once → re-explains and asks again", async () => {
    const { s, text } = await run([...throughExplain, U("चार हज़ार")]);
    expect(s.state).toBe("check");
    expect(s.checks[0].attempts).toBe(1);
    expect(text).toContain("फिर से समझाती");
  });

  it("'pata nahi' at consent → declined, nothing recorded", async () => {
    const { s, text } = await run([...throughExplain, U("4850"), U("12"), U("सिबिल में नाम जाएगा"), U("अपने लिए"), U("पता नहीं")]);
    expect(s.state).toBe("declined");
    expect(s.consent.recorded).toBeUndefined();
    expect(text).toContain("पहले एजेंट से बात");
  });

  it("'haan lekin…' at consent is not a clear yes", () => {
    expect(consentIntent("हाँ लेकिन पहले जुर्माना बताओ")).toBeNull();
    expect(consentIntent("मैं असहमत हूँ")).toBe("no");
    expect(consentIntent("मैं सुनीता, सहमत हूँ")).toBe("yes");
    expect(consentIntent("ಹೌದು, ನಾನು ಲಕ್ಷ್ಮಿ, ಒಪ್ಪುತ್ತೇನೆ")).toBe("yes");
  });

  it("missing penalty is announced, never invented", async () => {
    const { text } = await run(throughExplain, "kfs-missing-penalty");
    expect(text).toContain("नहीं लिखी है");
    expect(text).not.toContain("₹500");
  });

  it("unverified number is never spoken", async () => {
    const doc = structuredClone(sampleById("kfs-main")!);
    doc.facts.emi_amount = { status: "unverified", value: 4850, source_line: "EMI: ₹4,8?0", note: "passes disagree" };
    let s = newSession("t2", "tok");
    const said: string[] = [];
    for (const ev of toExplain) {
      const r = await step(s, ev.type === "extracted" ? { ...ev, facts: doc.facts } : ev);
      s = r.session;
      said.push(...r.say.map((x) => x.speak + " | " + x.display));
    }
    const r = await step(s, U("हाँ"));
    said.push(...r.say.map((x) => x.speak + " | " + x.display));
    const all = said.join("\n");
    expect(all).not.toContain("4,850");
    expect(all).not.toContain("चार हज़ार आठ सौ पचास");
    expect(all).toContain("साफ़ नहीं पढ़ पाई");
  });

  it("stop word pauses; 'aage' resumes", async () => {
    const { s } = await run([...toExplain, U("रुको")]);
    expect(s.paused).toBe(true);
    const r = await step(s, U("आगे"));
    expect(r.session.paused).toBe(false);
  });

  it("three silences pause the session", async () => {
    const { s } = await run([...toExplain, { type: "silence" }, { type: "silence" }, { type: "silence" }]);
    expect(s.paused).toBe(true);
  });

  it("two unclear replies switch to big buttons", async () => {
    const { s } = await run([...toExplain, U("a"), U("")]);
    expect(s.buttons).toBe(true);
  });

  it("advice questions are refused", async () => {
    const { text } = await run([...toExplain, U("loan lena chahiye kya?")]);
    expect(text).toContain("फ़ैसला आपका है");
  });
});

describe("offline question answering", () => {
  it("routes 'late hua toh kya hoga?' to the penalty clause", async () => {
    const { text } = await run([...toExplain, U("late hua toh kya hoga?")]);
    expect(text).toContain("₹500");
    expect(text).toContain("7 दिन");
  });
  it("'zameen jayegi kya?' → collateral: none", async () => {
    const { text } = await run([...toExplain, U("zameen jayegi kya?")]);
    expect(text).toContain("गिरवी नहीं");
  });
});

describe("Kannada", () => {
  it("switches language and speaks Kannada numbers", async () => {
    let s = newSession("k", "tok");
    const out: string[] = [];
    for (const ev of [{ type: "begin" }, U("ಕನ್ನಡ"), { type: "photo_ok", pageId: "p" }, U("ಇಲ್ಲ")] as FlowEvent[]) {
      const r = await step(s, ev);
      s = r.session;
    }
    const r = await step(s, { type: "extracted", facts: sampleById("kfs-weekly-flat")!.facts });
    out.push(...r.say.map((x) => x.speak));
    expect(r.session.lang).toBe("kn");
    expect(out.join(" ")).toContain("ಮೂವತ್ತು ಸಾವಿರ ರೂಪಾಯಿ");
  });
});

describe("helpers", () => {
  it("extractName", () => {
    expect(extractName("मैं सुनीता, इन शर्तों से सहमत हूँ")).toBe("सुनीता");
    expect(extractName("main Sunita sehmat hoon")).toBe("Sunita");
    expect(extractName("मैं सहमत हूँ")).toBeUndefined();
    expect(extractName("ನಾನು ಲಕ್ಷ್ಮಿ ಒಪ್ಪುತ್ತೇನೆ")).toBe("ಲಕ್ಷ್ಮಿ");
  });
  it("quickIntent basics", () => {
    expect(quickIntent("हाँ समझ गया")).toBe("yes");
    expect(quickIntent("samajh nahi aaya")).toBe("no");
    expect(quickIntent("4850 देना है")).not.toBe("no");
    expect(quickIntent("ruko")).toBe("stop");
    expect(quickIntent("EMI kitna hai?")).toBe("question");
  });
  it("model text with a bare number is caught", () => {
    expect(numbersOutsideSlots("आपकी किस्त {emi_amount} है")).toEqual([]);
    expect(numbersOutsideSlots("आपकी किस्त 4850 है")).toEqual([4850]);
    expect(numbersOutsideSlots("आपकी किस्त चार हज़ार है")).toEqual([4000]);
  });
});
