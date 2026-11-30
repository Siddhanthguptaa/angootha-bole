import type { FlowEvent } from "@/lib/flow/machine";
import { applyEvent, json } from "@/lib/server/flow";

// Events the browser may send. "extracted"/"photo_ok" are server-only (sent by other routes).
const CLIENT_EVENTS = new Set(["begin", "utterance", "silence", "button", "photo_blurry", "photos_done", "stop"]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ev = (await req.json().catch(() => null)) as FlowEvent | null;
  if (!ev || !CLIENT_EVENTS.has(ev.type)) return json({ error: "bad event" }, 400);
  if (ev.type === "utterance") ev.text = String(ev.text ?? "").slice(0, 1000);
  try {
    const v = await applyEvent(id, ev);
    return v ? json(v) : json({ error: "not found" }, 404);
  } catch (e) {
    console.error("event failed", e);
    return json({ error: "event failed" }, 500);
  }
}
