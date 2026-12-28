import { describe, expect, it } from "vitest";
import { keepSupportedClaims } from "./evidence";

const sheet = [{ source_id: "S1", source_name: "Report", published_date: "unknown", url: "https://example.com", key_facts: ["Arsenal\u2019s side  won 2-0."] }];
const claim = (evidence_quote: string, source_id = "S1") => ({ point: "A point.", evidence_quote, source_id });
const answer = (...claims: ReturnType<typeof claim>[]) => ({ core_pick: "Pick.", claims, critique_of_assumptions: "None." });

describe("keepSupportedClaims", () => {
  it("drops only the unsupported claim", () => {
    const result = keepSupportedClaims(answer(claim("won 2-0."), claim("won 5-0.")), sheet);
    expect(result.claims.map((c) => c.evidence_quote)).toEqual(["won 2-0."]);
  });
  it("accepts differences in apostrophes and spacing", () => {
    expect(keepSupportedClaims(answer(claim("Arsenal's side won")), sheet).claims).toHaveLength(1);
  });
  it("drops claims that cite a missing source", () => {
    expect(keepSupportedClaims(answer(claim("won 2-0.", "S9")), sheet).claims).toHaveLength(0);
  });
});
