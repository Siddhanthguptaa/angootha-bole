import { json } from "@/lib/server/flow";
import { sarvamEnabled, synthesize } from "@/lib/server/sarvam";
import { getSession } from "@/lib/server/store";

export async function POST(req: Request) {
  if (!sarvamEnabled()) return json({ error: "SARVAM_API_KEY not set" }, 501);
  const { text, lang, sessionId } = (await req.json().catch(() => ({}))) as { text?: string; lang?: string; sessionId?: string };
  if (!text || (lang !== "hi" && lang !== "kn")) return json({ error: "bad request" }, 400);
  // Only speak for real sessions, so a public deployment can't be used as a free TTS service.
  if (!sessionId || !(await getSession(sessionId).catch(() => null))) return json({ error: "unknown session" }, 403);
  try {
    const { audio, mime } = await synthesize(text.slice(0, 2500), lang);
    return new Response(new Uint8Array(audio), { headers: { "content-type": mime, "cache-control": "private, max-age=86400" } });
  } catch (e) {
    console.error("tts failed", e);
    return json({ error: "tts failed" }, 502);
  }
}
