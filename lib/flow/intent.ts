// Fast, deterministic intent matching for the common short replies.
// Anything not matched here goes to the LLM classifier (lib/llm/classify.ts).

import type { FactKey, Lang } from "../types";

export type Intent =
  | "yes" | "no" | "unsure" | "stop" | "resume" | "repeat" | "next"
  | "advice" | "question" | "lang_hi" | "lang_kn" | "self" | "other" | "unclear";

const norm = (s: string) =>
  s.toLowerCase().replace(/[.,!?।|"'“”‘’]/g, " ").replace(/\s+/g, " ").trim();

/** Whole-word / whole-phrase match on normalised text. A trailing "*" means "word starts with". */
const has = (t: string, words: string[]) => {
  const padded = ` ${t} `;
  return words.some((w) => (w.endsWith("*") ? padded.includes(` ${w.slice(0, -1)}`) : padded.includes(` ${w} `)));
};

const STOP = ["ruko", "ruk jao", "band karo", "ek minute", "ek min", "रुको", "रुक जाओ", "बंद करो", "एक मिनट", "ನಿಲ್ಲಿಸಿ", "ನಿಲ್ಲು", "ಒಂದು ನಿಮಿಷ", "stop", "wait"];
const RESUME = ["aage", "aage bolo", "chalo", "आगे", "चलो", "ಮುಂದೆ", "ಮುಂದುವರಿಸಿ", "continue", "go on"];
const REPEAT = ["phir se", "dobara", "fir se", "फिर से", "दोबारा", "फिर बोलो", "ಮತ್ತೆ ಹೇಳಿ", "ಇನ್ನೊಮ್ಮೆ", "repeat", "again"];
const UNSURE = ["pata nahi", "pata nahin", "nahi pata", "malum nahi", "soch*", "पता नहीं", "नहीं पता", "मालूम नहीं", "सोच*", "ಗೊತ್ತಿಲ್ಲ", "ಯೋಚಿಸ*", "not sure", "don't know", "dont know"];
const NO = ["nahi", "nahin", "na", "mat", "नहीं", "ना", "मत", "ಇಲ್ಲ", "ಬೇಡ", "ಸರಿಯಿಲ್ಲ", "ಒಪ್ಪಲ್ಲ", "no"];
const YES = [
  "haan", "han", "haa", "ha", "ji", "ji haan", "theek hai", "thik hai", "theek", "sahi", "samajh gaya", "samajh gayi", "samajh aaya", "sehmat",
  "हाँ", "हां", "हा", "जी", "ठीक है", "ठीक", "सही", "समझ गया", "समझ गई", "समझ गयी", "समझ आया", "सहमत",
  "ಹೌದು", "ಸರಿ", "ಸರಿಯಾಗಿದೆ", "ಅರ್ಥ ಆಯ್ತು", "ಅರ್ಥವಾಯಿತು", "ಒಪ್ಪುತ್ತೇನೆ", "ಒಪ್ಪಿಗೆ", "yes", "ok", "okay", "agree",
];
const ADVICE = ["lena chahiye", "le lun", "le loon", "lena theek", "लेना चाहिए", "ले लूँ", "ले लूं", "लेना ठीक", "should i", "ತಗೊಳ್ಳಬೇಕಾ", "ತೆಗೆದುಕೊಳ್ಳಬೇಕಾ", "ಒಳ್ಳೆಯದಾ"];
const LANG_KN = ["kannada", "कन्नड़", "कन्नड", "ಕನ್ನಡ"];
const LANG_HI = ["hindi", "हिंदी", "हिन्दी", "ಹಿಂದಿ"];
const SELF = ["apne liye", "khud", "mere liye", "अपने लिए", "खुद", "मेरे लिए", "ನನಗಾಗಿ", "ನನ್ನದೇ", "ನಾನೇ", "myself"];
const OTHER = ["ki taraf", "ke liye", "ki or se", "की तरफ़", "की तरफ", "के लिए", "की ओर से", "ಪರವಾಗಿ", "on behalf"];
const QUESTION = ["kya", "kitna", "kitni", "kitne", "kab", "kaise", "kyun", "kaun", "क्या", "कितना", "कितनी", "कितने", "कब", "कैसे", "क्यों", "कौन", "ಏನು", "ಎಷ್ಟು", "ಯಾವಾಗ", "ಹೇಗೆ", "ಯಾಕೆ", "ಏಕೆ", "what", "how", "when", "why"];

/** Classify a short reply. `context` narrows which intents make sense. */
export function quickIntent(
  text: string,
  context: "general" | "yesno" | "proxy" | "consent" | "language" = "general",
): Intent | null {
  const t = norm(text);
  if (!t || t.length < 2) return "unclear";
  if (has(t, STOP)) return "stop";
  if (context === "language") {
    if (has(t, LANG_KN)) return "lang_kn";
    if (has(t, LANG_HI)) return "lang_hi";
    return null;
  }
  if (has(t, LANG_KN) && t.split(" ").length <= 4) return "lang_kn";
  if (has(t, LANG_HI) && t.split(" ").length <= 4) return "lang_hi";
  if (context === "proxy") {
    if (has(t, OTHER) && !has(t, SELF)) return "other";
    if (has(t, SELF)) return "self";
  }
  if (has(t, ADVICE)) return "advice";
  if (has(t, UNSURE)) return "unsure";
  if (has(t, REPEAT)) return "repeat";
  const words = t.split(" ");
  const isQuestion = text.includes("?") || has(t, QUESTION);
  // Short replies only — "haan, par penalty kitna hai?" is a question, not a yes.
  if (!isQuestion && words.length <= 6) {
    // "samajh nahi aaya" must be no, so check NO before YES.
    if (has(t, NO)) return "no";
    if (has(t, YES)) return "yes";
  }
  if (context !== "consent" && has(t, RESUME) && words.length <= 3) return "next";
  if (isQuestion) return "question";
  return null;
}

/** Map a question to the explanation point that answers it (offline fallback, no LLM). */
export function topicOf(text: string): FactKey | "total" | "cash" | null {
  const t = norm(text);
  if (has(t, ["late", "der", "jurmana", "penalty", "fine", "देर", "जुर्माना", "पेनल्टी", "ತಡ", "ದಂಡ"])) return "late_penalty";
  if (has(t, ["zameen", "jameen", "ghar", "sona", "gold", "girvi", "collateral", "ज़मीन", "जमीन", "घर", "सोना", "गिरवी", "ಜಮೀನು", "ಮನೆ", "ಚಿನ್ನ", "ಅಡಮಾನ"])) return "collateral";
  if (has(t, ["chhoot*", "chhut*", "nahi bhara", "nahi diya", "default", "छूट*", "नहीं भरा", "नहीं दिया", "ತಪ್ಪಿದರೆ", "ಕಟ್ಟದಿದ್ದರೆ"])) return "default_consequence";
  if (has(t, ["haath", "milega", "milenge", "हाथ", "मिलेगा", "मिलेंगे", "ಕೈಗೆ", "ಸಿಗುತ್ತ*"])) return "cash";
  if (has(t, ["kul", "total", "wapas", "कुल", "वापस", "ಒಟ್ಟು", "ವಾಪಸ್"])) return "total";
  if (has(t, ["byaj", "interest", "rate", "apr", "ब्याज", "रेट", "ಬಡ್ಡಿ"])) return "interest_rate";
  if (has(t, ["emi", "kisht", "kist", "किस्त", "क़िस्त", "ईएमआई", "ಕಂತು", "mahine", "महीने", "ತಿಂಗಳು"])) return "emi_amount";
  if (has(t, ["fees", "fee", "processing", "bima", "insurance", "फ़ीस", "फीस", "बीमा", "ಶುಲ್ಕ", "ವಿಮೆ"])) return "processing_fee";
  if (has(t, ["kitne din", "kab tak", "tenure", "कब तक", "कितने दिन", "ಎಷ್ಟು ದಿನ"])) return "number_of_instalments";
  return null;
}

export function langOfScript(text: string): Lang | null {
  if (/[ಀ-೿]/.test(text)) return "kn";
  if (/[ऀ-ॿ]/.test(text)) return "hi";
  return null;
}
