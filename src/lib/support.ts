import { z } from "zod";
import type { AgentId, AgentResponses } from "./arena-schemas";

const AGENTS: AgentId[] = ["critic", "strategist", "visionary"];

export const supportResultSchema = z.object({
  results: z.array(
    z.object({ id: z.string(), support: z.enum(["supported", "partly", "not_supported"]) }),
  ),
});
export type SupportResult = z.infer<typeof supportResultSchema>["results"];

export const supportJsonSchema: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["results"],
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "support"],
        properties: {
          id: { type: "string" },
          support: { type: "string", enum: ["supported", "partly", "not_supported"] },
        },
      },
    },
  },
};

export function claimsToCheck(responses: AgentResponses) {
  return AGENTS.flatMap((agent) =>
    (responses[agent]?.claims ?? []).map((claim, index) => ({
      id: `${agent}-${index}`,
      claim: claim.point,
      quote: claim.evidence_quote,
    })),
  );
}

/** A claim the checker skipped stays unlabelled. */
export function applySupport(responses: AgentResponses, results: SupportResult): AgentResponses {
  const byId = new Map(results.map((item) => [item.id, item.support]));
  const next: AgentResponses = { ...responses };
  for (const agent of AGENTS) {
    const response = responses[agent];
    if (!response) continue;
    next[agent] = {
      ...response,
      claims: response.claims.map((claim, index) => {
        const support = byId.get(`${agent}-${index}`);
        return support ? { ...claim, support } : claim;
      }),
    };
  }
  return next;
}
