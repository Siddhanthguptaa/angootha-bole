// Agent shortcut for demos: use a built-in sample Key Facts Statement as the photographed page.
import { promises as fs } from "node:fs";
import path from "node:path";
import { sampleById } from "@/lib/demo/samples";
import { applyEvent, json } from "@/lib/server/flow";
import { saveFile } from "@/lib/server/store";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { sampleId } = (await req.json().catch(() => ({}))) as { sampleId?: string };
  const sample = sampleId ? sampleById(sampleId) : undefined;
  if (!sample) return json({ error: "unknown sample" }, 400);
  let img: Buffer;
  try {
    img = await fs.readFile(path.join(process.cwd(), "public", "samples", `${sample.id}.png`));
  } catch {
    return json({ error: "sample image missing — run npm run samples" }, 500);
  }
  await saveFile(id, "page-1.png", img);
  const v = await applyEvent(id, { type: "photos_done" }, (s) => {
    s.pages = ["page-1.png"];
    s.sampleId = sample.id;
    s.events.push({ at: new Date().toISOString(), type: "sample_document", detail: sample.id });
  });
  return v ? json(v) : json({ error: "not found" }, 404);
}
