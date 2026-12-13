import { factSheetSchema, type FactSheet } from "./arena-schemas";

export type TelemetryResult = {
  title: string;
  url: string;
  content: string;
  published_date?: string;
};

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    nbsp: " ",
    quot: '"',
  };
  return value
    .replace(/&(#x[0-9a-f]+|#\d+|amp|apos|gt|lt|nbsp|quot);/gi, (match, entity: string) => {
      if (entity.startsWith("#x")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
      if (entity.startsWith("#")) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
      return named[entity.toLowerCase()] ?? match;
    })
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactSentence(sentence: string): string {
  if (sentence.length <= 500) return sentence;
  const shortened = sentence.slice(0, 497);
  return `${shortened.slice(0, shortened.lastIndexOf(" ") > 400 ? shortened.lastIndexOf(" ") : 497)}...`;
}

export function extractKeyFacts(content: string): string[] {
  const cleaned = decodeEntities(
    content.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " "),
  );
  const sentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [];
  const boilerplate = /cookie|subscribe|newsletter|sign up|all rights reserved|advertisement|accept cookies/i;
  return sentences
    .map((sentence) => compactSentence(sentence.trim()))
    .filter((sentence) => sentence.length > 0 && !boilerplate.test(sentence))
    .slice(0, 4);
}

/** Deterministic extraction avoids a fifth LLM call and sends only compact evidence to agents. */
export function buildFactSheet(results: TelemetryResult[]): FactSheet {
  return factSheetSchema.parse(results.slice(0, 7).map((result, index) => ({
    source_id: `S${index + 1}`,
    source_name: decodeEntities(result.title).slice(0, 300) || `Source ${index + 1}`,
    published_date: result.published_date && /^\d{4}-\d{2}-\d{2}$/.test(result.published_date)
      ? result.published_date
      : "unknown",
    url: result.url,
    key_facts: extractKeyFacts(result.content),
  })));
}
