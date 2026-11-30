import { applyEvent, json } from "@/lib/server/flow";
import { getSession, saveFile } from "@/lib/server/store";

const MAX = 12 * 1024 * 1024;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getSession(id).catch(() => null);
  if (!s) return json({ error: "not found" }, 404);
  const form = await req.formData();
  const file = form.get("image");
  if (!(file instanceof Blob) || file.size === 0 || file.size > MAX) return json({ error: "bad image" }, 400);
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return json({ error: "unsupported image type" }, 400);
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const name = `page-${s.pages.length + 1}.${ext}`;
  await saveFile(id, name, Buffer.from(await file.arrayBuffer()));
  const v = await applyEvent(id, { type: "photo_ok", pageId: name });
  return json(v);
}
