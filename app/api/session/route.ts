import { newSession } from "@/lib/flow/session";
import { json, view } from "@/lib/server/flow";
import { newId, saveSession } from "@/lib/server/store";

// On a public deployment, set AGENT_PIN so only field agents can start sessions
// (each session spends Claude + Sarvam credits).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { agentName?: string; lenderBranch?: string; pin?: string };
  const required = process.env.OPEN_ACCESS === "1" ? undefined : process.env.AGENT_PIN;
  if (required && body.pin !== required) return json({ error: "Agent PIN required" }, 401);
  const s = newSession(newId(), newId(12), {
    agentName: body.agentName?.slice(0, 60),
    lenderBranch: body.lenderBranch?.slice(0, 60),
  });
  await saveSession(s);
  return json(view(s));
}
