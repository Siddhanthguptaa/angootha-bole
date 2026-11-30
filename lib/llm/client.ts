// Thin wrapper over the Anthropic SDK for schema-constrained calls.
// Server-side refusal fallback is enabled ("default" routing) so a safety decline on one
// model is retried on a suitable fallback inside the same request.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const llmEnabled = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
export const MODEL = () => process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
export const VERIFY_MODEL = () => process.env.ANTHROPIC_VERIFY_MODEL || MODEL();

let _client: Anthropic | null = null;
const client = () => (_client ??= new Anthropic());

export type Content = Anthropic.Beta.BetaContentBlockParam[];

export async function structured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  content: Content | string;
  effort?: "low" | "medium" | "high";
  model?: string;
  maxTokens?: number;
}): Promise<z.infer<S> | null> {
  const res = await client().beta.messages.parse({
    model: opts.model ?? MODEL(),
    max_tokens: opts.maxTokens ?? 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: opts.system,
    output_config: { format: betaZodOutputFormat(opts.schema), effort: opts.effort ?? "low" },
    messages: [{ role: "user", content: opts.content }],
  });
  if (res.stop_reason === "refusal") return null;
  return (res.parsed_output as z.infer<S> | null) ?? null;
}
