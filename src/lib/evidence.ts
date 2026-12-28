import type { AgentResponse, FactSheet } from "./arena-schemas";

/** Ignore differences in quote style and spacing, never in wording. */
function normalise(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Keep only claims whose quotation really appears in the cited source. */
export function keepSupportedClaims(response: AgentResponse, factSheet: FactSheet): AgentResponse {
  const claims = response.claims.filter((claim) => {
    const source = factSheet.find((item) => item.source_id === claim.source_id);
    const quote = normalise(claim.evidence_quote);
    return Boolean(quote) && Boolean(source?.key_facts.some((fact) => normalise(fact).includes(quote)));
  });
  return { ...response, claims };
}
