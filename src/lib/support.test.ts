import { describe, expect, it } from "vitest";
import { addReceipts, agentResponseToMarkdown, type AgentResponses } from "./arena-schemas";
import { applySupport, claimsToCheck } from "./support";

const responses: AgentResponses = {
  critic: {
    core_pick: "Yes",
    claims: [{ point: "A", evidence_quote: "a", source_id: "S1" }],
    critique_of_assumptions: "None",
  },
  strategist: null,
  visionary: null,
};

describe("support check", () => {
  it("lists claims with stable ids", () => {
    expect(claimsToCheck(responses)).toEqual([{ id: "critic-0", claim: "A", quote: "a" }]);
  });
  it("labels checked claims and leaves skipped ones alone", () => {
    const labelled = applySupport(responses, [{ id: "critic-0", support: "partly" }]);
    expect(agentResponseToMarkdown(labelled.critic!, [])).toContain("Partly supported");
    expect(applySupport(responses, []).critic!.claims[0]!.support).toBeUndefined();
  });
  it("adds up receipts", () => {
    const part = { calls: 1, inputTokens: 10, outputTokens: 2, costUsd: 0.5 };
    expect(addReceipts([part, undefined, part])).toEqual({ calls: 2, inputTokens: 20, outputTokens: 4, costUsd: 1 });
  });
});
