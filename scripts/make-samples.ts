// Renders each synthetic Key Facts Statement in lib/demo/samples.ts to public/samples/<id>.png
// (clean scan, phone-photo look, or blurry) so the demo and the eval use real images.
// Run: npm run samples

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { SAMPLES, type SampleDoc } from "../lib/demo/samples";
import { launch } from "../lib/server/browser";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function docHtml(d: SampleDoc): string {
  const rows = d.lines.map((l) => `<tr><td class="k">${esc(l.label)}</td><td>${esc(l.value)}</td></tr>`).join("");
  const transform =
    d.style === "photo"
      ? "transform: perspective(1400px) rotateX(4deg) rotateZ(-1.6deg) scale(.96); box-shadow: 0 30px 60px rgba(0,0,0,.35);"
      : "";
  const filter = d.style === "blurry" ? "filter: blur(2.6px) contrast(.8) brightness(1.05);" : d.style === "photo" ? "filter: contrast(.92) sepia(.12);" : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin:0; background:${d.style === "photo" ? "linear-gradient(135deg,#7a6a55,#4b3f33)" : "#fff"}; font-family: "Times New Roman", serif; }
    .wrap { width: 1100px; padding: 50px 0; display:flex; justify-content:center; }
    .page { width: 960px; background: #fffdf8; padding: 48px 56px; ${transform} ${filter} }
    h1 { font-size: 30px; margin: 0 0 4px; text-align:center; letter-spacing:.5px }
    .sub { text-align:center; font-size:17px; color:#333; margin-bottom: 22px }
    table { width:100%; border-collapse: collapse; font-size: 21px; }
    td { border: 1.5px solid #222; padding: 10px 14px; vertical-align: top; }
    td.k { width: 42%; font-weight: bold; background: #f3efe6; }
    .foot { margin-top: 26px; font-size: 16px; color:#333 }
    .sig { margin-top: 40px; display:flex; justify-content: space-between; font-size:17px }
    .stamp { position:absolute; right:80px; top:60px; color:#b00; border:3px solid #b00; padding:6px 12px; font: bold 22px sans-serif; transform: rotate(8deg); opacity:.75 }
  </style></head><body><div class="wrap"><div class="page" style="position:relative">
    <div class="stamp">SAMPLE</div>
    <h1>KEY FACTS STATEMENT</h1>
    <div class="sub">${esc(d.title.split("—")[0].trim())} &middot; Loan Account No. XXXXXXXX4821</div>
    <table>${rows}</table>
    <div class="foot">The borrower has been explained the above terms in a language understood by them. This is a synthetic sample document for demonstration only.</div>
    <div class="sig"><span>Borrower signature / thumb impression: ____________</span><span>Date: 28/11/2026</span></div>
  </div></div></body></html>`;
}

async function main() {
  const out = path.join(process.cwd(), "public", "samples");
  await mkdir(out, { recursive: true });
  const browser = await launch();
  try {
    for (const d of SAMPLES) {
      const page = await browser.newPage();
      await page.setViewport({ width: 1100, height: 1400, deviceScaleFactor: 1 });
      await page.setContent(docHtml(d), { waitUntil: "load" });
      const el = await page.$(".wrap");
      const png = await el!.screenshot({ type: "png" });
      await writeFile(path.join(out, `${d.id}.png`), png);
      await page.close();
      console.log(`✓ ${d.id}.png  (${d.style})  ${d.purpose}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
