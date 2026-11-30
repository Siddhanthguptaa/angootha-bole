import { step, type FlowEvent, type StepResult } from "../flow/machine";
import type { Session } from "../flow/session";
import { makeBrain } from "../llm/brain";
import { getSession, saveSession, withSessionLock } from "./store";

export interface ClientView {
  id: string;
  receiptToken: string;
  state: Session["state"];
  lang: Session["lang"];
  say: StepResult["say"];
  listen: boolean;
  buttons: boolean;
  paused: boolean;
  photoStage: Session["photoStage"];
  pages: number;
  pageNames: string[];
  facts: Session["facts"];
  calc: Session["calc"];
  points: Session["points"];
  pointIndex: number;
  checks: { id: string; attempts: number; passed: boolean | null }[];
  checkIndex: number;
  outcome: Session["outcome"];
  consent: { proxy?: string; proxyFor?: string; name?: string; at?: string };
  extraction?: Session["extraction"];
}

export function view(s: Session, r?: Pick<StepResult, "say" | "listen">): ClientView {
  return {
    id: s.id,
    receiptToken: s.receiptToken,
    state: s.state,
    lang: s.lang,
    say: r?.say ?? [],
    listen: r?.listen ?? false,
    buttons: s.buttons,
    paused: s.paused,
    photoStage: s.photoStage,
    pages: s.pages.length,
    pageNames: s.pages,
    facts: s.facts,
    calc: s.calc,
    points: s.points,
    pointIndex: s.pointIndex,
    checks: s.checks.map((c) => ({ id: c.id, attempts: c.attempts, passed: c.passed })),
    checkIndex: s.checkIndex,
    outcome: s.outcome,
    consent: {
      proxy: s.consent.proxy,
      proxyFor: s.consent.proxyFor,
      name: s.consent.recorded?.name,
      at: s.consent.recorded?.at,
    },
    extraction: s.extraction,
  };
}

/** Load → step → save, serialised per session. */
export async function applyEvent(id: string, ev: FlowEvent, mutate?: (s: Session) => void): Promise<ClientView | null> {
  return withSessionLock(id, async () => {
    const s = await getSession(id);
    if (!s) return null;
    mutate?.(s);
    const r = await step(s, ev, makeBrain());
    await saveSession(r.session);
    return view(r.session, r);
  });
}

export const json = (data: unknown, status = 200) => Response.json(data, { status });
