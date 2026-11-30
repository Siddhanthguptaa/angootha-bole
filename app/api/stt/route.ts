import { json } from "@/lib/server/flow";
import { sarvamEnabled, transcribe } from "@/lib/server/sarvam";
import { getSession, saveFile, newId } from "@/lib/server/store";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!sarvamEnabled()) return json({ error: "SARVAM_API_KEY not set" }, 501);
  const form = await req.formData();
  const audio = form.get("audio");
  const sessionId = String(form.get("sessionId") ?? "");
  if (!(audio instanceof Blob) || audio.size === 0 || audio.size > 5 * 1024 * 1024) return json({ error: "bad audio" }, 400);
  const s = await getSession(sessionId).catch(() => null);
  if (!s) return json({ error: "unknown session" }, 404);

  const buf = Buffer.from(await audio.arrayBuffer());
  const ext = audio.type.includes("webm") ? "webm" : audio.type.includes("ogg") ? "ogg" : "wav";
  // Keep every utterance: the consent clip is the legal proof, the rest is the audit trail.
  const audioId = `utt-${Date.now()}-${newId(4)}.${ext}`;
  await saveFile(sessionId, audioId, buf);
  try {
    const r = await transcribe(buf, audio.type || "audio/wav", audioId);
    return json({ text: r.text, lang: r.lang, languageProbability: r.languageProbability, audioId });
  } catch (e) {
    console.error("stt failed", e);
    return json({ error: "stt failed", audioId }, 502);
  }
}
