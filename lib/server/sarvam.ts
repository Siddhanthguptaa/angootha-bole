// Sarvam AI REST client: Saaras speech-to-text and Bulbul text-to-speech.
// Docs: https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
//       https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert

import type { Lang } from "../types";
import { sha256, ttsCacheGet, ttsCachePut } from "./store";

const BASE = "https://api.sarvam.ai";

export const sarvamEnabled = () => !!process.env.SARVAM_API_KEY;

const LANG_CODE: Record<Lang, string> = { hi: "hi-IN", kn: "kn-IN" };

export interface SttResult {
  text: string;
  lang: Lang | null;
  languageProbability: number | null;
  raw?: unknown;
}

export async function transcribe(audio: Buffer, mime: string, filename = "speech.wav"): Promise<SttResult> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mime }), filename);
  form.append("model", process.env.SARVAM_STT_MODEL || "saaras:v4");
  form.append("mode", process.env.SARVAM_STT_MODE || "transcribe");
  form.append("language_code", "unknown"); // auto-detect: users switch between Hindi, Kannada, Hinglish
  const res = await fetch(`${BASE}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY! },
    body: form,
  });
  if (!res.ok) throw new Error(`Sarvam STT ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { transcript?: string; language_code?: string | null; language_probability?: number | null };
  const code = j.language_code ?? "";
  // Hinglish (en-IN) is answered in Hindi.
  const lang: Lang | null = code.startsWith("kn") ? "kn" : code.startsWith("hi") || code.startsWith("en") ? "hi" : null;
  return { text: (j.transcript ?? "").trim(), lang, languageProbability: j.language_probability ?? null };
}

export async function synthesize(text: string, lang: Lang): Promise<{ audio: Buffer; mime: string }> {
  const model = process.env.SARVAM_TTS_MODEL || "bulbul:v3";
  const speaker = process.env.SARVAM_TTS_SPEAKER || "ishita";
  const pace = Number(process.env.SARVAM_TTS_PACE || 0.9);
  const key = sha256(JSON.stringify({ text, lang, model, speaker, pace, v: 1 }));
  const cached = await ttsCacheGet(key);
  if (cached) return { audio: cached, mime: "audio/mpeg" };

  const res = await fetch(`${BASE}/text-to-speech`, {
    method: "POST",
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY!, "content-type": "application/json" },
    body: JSON.stringify({
      text: text.slice(0, 2500),
      language_code: LANG_CODE[lang],
      model,
      speaker,
      pace,
      speech_sample_rate: 24000,
      output_audio_codec: "mp3",
      // We already spell numbers out ourselves; keep the model from re-normalising them.
      enable_preprocessing: false,
    }),
  });
  if (!res.ok) throw new Error(`Sarvam TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { audios?: string[] };
  if (!j.audios?.length) throw new Error("Sarvam TTS: empty response");
  const audio = Buffer.concat(j.audios.map((a) => Buffer.from(a, "base64")));
  await ttsCachePut(key, audio);
  return { audio, mime: "audio/mpeg" };
}
