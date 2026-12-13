import { describe, expect, it } from "vitest";
import {
  agentResponseSchema,
  judgeVerdictSchema,
  normalizePrompt,
  parseModelJson,
} from "./arena-schemas";
import { buildFactSheet, extractKeyFacts } from "./fact-sheet";

describe("episode prompt caching", () => {
  it("matches case, punctuation, and surrounding whitespace variants", () => {
    expect(normalizePrompt("  Who won the 2026 FIFA World Cup?!  ")).toBe(
      normalizePrompt("who won the 2026 fifa world cup"),
    );
  });

  it("keeps distinct questions distinct", () => {
    expect(normalizePrompt("Who won the 2026 FIFA World Cup?")).not.toBe(
      normalizePrompt("Who will win the 2026 FIFA World Cup?"),
    );
  });
});

describe("compact shared fact sheet", () => {
  it("removes HTML and boilerplate and keeps at most four facts", () => {
    const facts = extractKeyFacts(
      "<p>Arsenal won 2–0. Subscribe to our newsletter! The manager praised the defence. The match ended on Sunday. Attendance was 60,000. Extra fact.</p>",
    );
    expect(facts).toHaveLength(4);
    expect(facts.some((fact) => fact.includes("Subscribe"))).toBe(false);
    expect(facts.some((fact) => fact.includes("<p>"))).toBe(false);
  });

  it("uses stable source IDs and unknown for missing publication dates", () => {
    const sheet = buildFactSheet([{ title: "Match report", url: "https://example.com/report", content: "Arsenal won 2–0." }]);
    expect(sheet[0]).toMatchObject({ source_id: "S1", published_date: "unknown" });
  });
});

describe("strict debater output", () => {
  it("accepts the requested compact JSON shape", () => {
    const response = parseModelJson(JSON.stringify({
      core_pick: "Arsenal won the match.",
      claims: [{ point: "Arsenal won by two goals.", evidence_quote: "Arsenal won 2–0.", source_id: "S1" }],
      critique_of_assumptions: "No date mismatch was present in the supplied source.",
    }), agentResponseSchema);
    expect(response.claims).toHaveLength(1);
  });

  it("rejects claims longer than 25 words", () => {
    const response = {
      core_pick: "A direct answer.",
      claims: [{ point: Array.from({ length: 26 }, (_, index) => `word${index + 1}`).join(" "), evidence_quote: "Exact quote.", source_id: "S1" }],
      critique_of_assumptions: "No mismatch.",
    };
    expect(() => agentResponseSchema.parse(response)).toThrow();
  });

  it("rejects judge winners outside the three arena agents", () => {
    expect(() => judgeVerdictSchema.parse({
      winner: "fourth-agent",
      rationale: "Decisive rationale.",
      evidence: [],
      bottom_line: ["Do not trust unsupported claims."],
    })).toThrow();
  });
});
