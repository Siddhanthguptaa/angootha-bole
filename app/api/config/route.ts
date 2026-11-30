import { connection } from "next/server";
import { llmEnabled, MODEL } from "@/lib/llm/client";
import { sarvamEnabled } from "@/lib/server/sarvam";

// Read at request time (not prerendered), so changing env vars on the host takes effect without a rebuild.
export async function GET() {
  await connection();
  return Response.json({
    voice: sarvamEnabled() ? "sarvam" : "browser",
    llm: llmEnabled(),
    model: llmEnabled() ? MODEL() : null,
    agentPinRequired: process.env.OPEN_ACCESS !== "1" && !!process.env.AGENT_PIN,
  });
}
