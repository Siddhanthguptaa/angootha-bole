import { json, view } from "@/lib/server/flow";
import { getSession } from "@/lib/server/store";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getSession(id).catch(() => null);
  if (!s) return json({ error: "not found" }, 404);
  return json({ ...view(s), transcript: s.transcript, events: s.events });
}
