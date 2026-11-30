import { htmlToPdf } from "@/lib/server/browser";
import { proofHtml } from "@/lib/server/proof";
import { getSession } from "@/lib/server/store";

export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getSession(id).catch(() => null);
  if (!s) return new Response("not found", { status: 404 });
  const { html, digest } = await proofHtml(s);
  if (new URL(req.url).searchParams.get("format") === "html") {
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  try {
    const pdf = await htmlToPdf(html);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="acknowledgment-${s.id}.pdf"`,
        "x-record-digest": digest,
      },
    });
  } catch (e) {
    console.error("pdf failed, serving HTML", e);
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
}
