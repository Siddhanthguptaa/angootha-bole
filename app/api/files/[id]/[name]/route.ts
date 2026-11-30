// Serves a session's photos and audio. Possession of the unguessable session id is the access
// check (agent device), or ?t=<receiptToken> for the borrower's receipt page.
import { getSession, readFile, sessionByToken } from "@/lib/server/store";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", wav: "audio/wav", webm: "audio/webm", ogg: "audio/ogg",
};

export async function GET(req: Request, ctx: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await ctx.params;
  const t = new URL(req.url).searchParams.get("t");
  const s = t ? await sessionByToken(t) : await getSession(id).catch(() => null);
  if (!s || s.id !== id) return new Response("not found", { status: 404 });
  const ext = name.split(".").pop() ?? "";
  if (!TYPES[ext]) return new Response("not found", { status: 404 });
  const data = await readFile(id, name).catch(() => null);
  if (!data) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "content-type": TYPES[ext], "cache-control": "private, max-age=3600" } });
}
