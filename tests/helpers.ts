import type { Field, KfsFacts } from "@/lib/types";
import { emptyFacts } from "@/lib/facts";

/** Build facts where every given key is "found" with a synthetic source line. */
export function makeFacts(values: Partial<Record<keyof KfsFacts, number | string>>): KfsFacts {
  const f = emptyFacts();
  for (const [k, v] of Object.entries(values)) {
    (f as unknown as Record<string, Field>)[k] = { status: "found", value: v as never, source_line: `${k}: ${v}` };
  }
  return f;
}
