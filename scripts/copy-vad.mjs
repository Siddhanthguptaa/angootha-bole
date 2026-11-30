// Copies the Silero VAD model, its audio worklet, and the onnxruntime-web WASM runtime
// into public/vad so the browser can load them (runs automatically before dev/build).
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, "public", "vad");
mkdirSync(out, { recursive: true });
const files = [
  ["node_modules/@ricky0123/vad-web/dist/vad.worklet.bundle.min.js", "vad.worklet.bundle.min.js"],
  ["node_modules/@ricky0123/vad-web/dist/silero_vad_v5.onnx", "silero_vad_v5.onnx"],
  ["node_modules/@ricky0123/vad-web/dist/silero_vad_legacy.onnx", "silero_vad_legacy.onnx"],
  ["node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.wasm"],
  ["node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.mjs"],
];
for (const [from, to] of files) {
  const src = path.join(root, from);
  if (!existsSync(src)) {
    console.warn(`copy-vad: missing ${from}`);
    continue;
  }
  copyFileSync(src, path.join(out, to));
}
console.log("copy-vad: VAD assets ready in public/vad");
