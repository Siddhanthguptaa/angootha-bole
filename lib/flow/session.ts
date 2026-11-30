import type { CalcResult, FactKey, KfsFacts, Lang } from "../types";

export type State =
  | "start"
  | "photo"
  | "extract"
  | "summary"
  | "explain"
  | "check"
  | "consent_proxy"
  | "consent"
  | "consent_confirm"
  | "proof"
  | "needs_human"
  | "declined";

export type PointId = "amount" | "instalment" | "total" | "rate" | "penalty" | "consequence";

export interface Say {
  speak: string; // text sent to TTS (numbers as words)
  display: string; // caption on screen (numbers as digits)
  lang: Lang;
  focus?: PointId | "check" | "consent";
}

export interface CheckItem {
  id: "emi" | "count" | "default" | "penalty";
  point: PointId;
  kind: "number" | "meaning";
  expectKey: FactKey;
  attempts: number;
  answers: { text: string; correct: boolean; at: string }[];
  passed: boolean | null;
}

export interface Turn {
  at: string;
  role: "app" | "user" | "system";
  state: State;
  text: string; // display text (app) or transcript (user)
  intent?: string;
  lang?: Lang;
}

export interface AuditEvent {
  at: string;
  type: string;
  detail?: string;
}

export interface ExtractionMeta {
  model: string;
  passes: number;
  disagreements: FactKey[];
  ms: number;
  demo?: boolean;
}

export interface Session {
  id: string;
  receiptToken: string;
  createdAt: string;
  updatedAt: string;
  agentName?: string;
  lenderBranch?: string;
  lang: Lang;
  state: State;
  photoStage: "capture" | "more";
  pages: string[];
  /** Set when the agent used a built-in sample document (demo). */
  sampleId?: string;
  facts: KfsFacts | null;
  calc: CalcResult | null;
  extraction?: ExtractionMeta;
  points: PointId[];
  pointIndex: number;
  checks: CheckItem[];
  checkIndex: number;
  consent: {
    proxy?: "self" | "other";
    proxyFor?: string;
    askedName?: boolean;
    pending?: { utterance: string; name?: string; audioId?: string };
    recorded?: {
      utterance: string;
      name?: string;
      audioId?: string;
      method: "voice" | "button";
      at: string;
    };
  };
  outcome?: "consented" | "needs_human" | "declined" | "abandoned";
  needsHumanReason?: string;
  counters: { unclear: number; silence: number };
  buttons: boolean;
  paused: boolean;
  lastPrompt: Say[];
  transcript: Turn[];
  events: AuditEvent[];
  questionsAsked: { text: string; topic: string | null; answered: boolean }[];
}

export function newSession(id: string, receiptToken: string, opts: { agentName?: string; lenderBranch?: string } = {}): Session {
  const now = new Date().toISOString();
  return {
    id,
    receiptToken,
    createdAt: now,
    updatedAt: now,
    agentName: opts.agentName,
    lenderBranch: opts.lenderBranch,
    lang: "hi",
    state: "start",
    photoStage: "capture",
    pages: [],
    facts: null,
    calc: null,
    points: [],
    pointIndex: 0,
    checks: [],
    checkIndex: 0,
    consent: {},
    counters: { unclear: 0, silence: 0 },
    buttons: false,
    paused: false,
    lastPrompt: [],
    transcript: [],
    events: [{ at: now, type: "session_created", detail: opts.agentName ? `agent: ${opts.agentName}` : undefined }],
    questionsAsked: [],
  };
}
