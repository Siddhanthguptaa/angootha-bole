import { sampleById } from "@/lib/demo/samples";
import { extractFacts } from "@/lib/llm/extract";
import { llmEnabled } from "@/lib/llm/client";
import { applyEvent, json } from "@/lib/server/flow";
import { getSession, readFile, saveFile } from "@/lib/server/store";

export const maxDuration = 120;

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getSession(id).catch(() => null);
  if (!s) return json({ error: "not found" }, 404);
  if (s.state !== "extract") return json({ error: `not in extract state (${s.state})` }, 409);

  const sample = s.sampleId ? sampleById(s.sampleId) : undefined;

  if (!llmEnabled()) {
    if (sample) {
      return json(
        await applyEvent(id, {
          type: "extracted",
          facts: sample.facts,
          meta: { model: "demo (sample facts, no API key)", passes: 0, disagreements: [], ms: 0, demo: true },
        }),
      );
    }
    return json(await applyEvent(id, { type: "extract_failed", reason: "ANTHROPIC_API_KEY not set" }));
  }

  const images: { data: Buffer; mime: string }[] = [];
  for (const p of s.pages) {
    const data = await readFile(id, p);
    if (data) images.push({ data, mime: MIME[p.split(".").pop() ?? "jpg"] ?? "image/jpeg" });
  }
  if (!images.length) return json(await applyEvent(id, { type: "extract_failed", reason: "no pages" }));

  try {
    const out = await extractFacts(images);
    if (!out) return json(await applyEvent(id, { type: "extract_failed", reason: "model returned no result" }));
    await saveFile(id, "extraction.json", Buffer.from(JSON.stringify(out, null, 1)));
    if (!out.isLoanDocument) return json(await applyEvent(id, { type: "extract_failed", reason: "not a loan document" }));
    return json(
      await applyEvent(id, {
        type: "extracted",
        facts: out.facts,
        meta: { model: out.model, passes: 2, disagreements: out.disagreements, ms: out.ms },
      }),
    );
  } catch (e) {
    console.error("extraction failed", e);
    return json(await applyEvent(id, { type: "extract_failed", reason: (e as Error).message.slice(0, 200) }));
  }
}
