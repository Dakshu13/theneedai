import { z } from "zod";

const wordCount = (value: string) => value.trim().split(/\s+/).filter(Boolean).length;
const words = (maximum: number) =>
  z.string().trim().min(1).max(maximum * 20).refine((value) => wordCount(value) <= maximum, {
    message: `Must contain at most ${maximum} words`,
  });

export const factSourceSchema = z.object({
  source_id: z.string().regex(/^S\d+$/),
  source_name: z.string().trim().min(1).max(300),
  published_date: z.string().regex(/^(\d{4}-\d{2}-\d{2}|unknown)$/),
  url: z.string().url().max(2000),
  key_facts: z.array(z.string().trim().min(1).max(500)).max(4),
});

export const factSheetSchema = z.array(factSourceSchema).max(7);
export type FactSource = z.infer<typeof factSourceSchema>;
export type FactSheet = z.infer<typeof factSheetSchema>;

export const agentResponseSchema = z.object({
  core_pick: z.string().trim().min(1).max(600),
  claims: z.array(
    z.object({
      point: words(25),
      evidence_quote: z.string().trim().min(1).max(500),
      source_id: z.string().regex(/^S\d+$/),
      // Added by the support check, never by the agent itself.
      support: z.enum(["supported", "partly", "not_supported"]).optional(),
    }),
  ).max(5),
  critique_of_assumptions: words(40),
});
export type AgentResponse = z.infer<typeof agentResponseSchema>;
export type AgentId = "critic" | "strategist" | "visionary";

export const receiptSchema = z.object({
  calls: z.number().int().min(0).max(10),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  costUsd: z.number().min(0).max(100),
});
export type Receipt = z.infer<typeof receiptSchema>;

export function addReceipts(parts: Array<Receipt | undefined>): Receipt {
  return parts.reduce<Receipt>(
    (total, part) =>
      part
        ? {
            calls: total.calls + part.calls,
            inputTokens: total.inputTokens + part.inputTokens,
            outputTokens: total.outputTokens + part.outputTokens,
            costUsd: total.costUsd + part.costUsd,
          }
        : total,
    { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
  );
}

export const agentResponsesSchema = z.object({
  receipt: receiptSchema.optional(),
  critic: agentResponseSchema.nullable(),
  strategist: agentResponseSchema.nullable(),
  visionary: agentResponseSchema.nullable(),
});
export type AgentResponses = z.infer<typeof agentResponsesSchema>;

export const judgeVerdictSchema = z.object({
  winner: z.enum(["critic", "strategist", "visionary"]),
  rationale: z.string().trim().min(1).max(1200),
  evidence: z.array(
    z.object({
      point: z.string().trim().min(1).max(500),
      source_id: z.string().regex(/^S\d+$/),
    }),
  ).max(6),
  bottom_line: z.array(z.string().trim().min(1).max(500)).max(5),
});
export type JudgeVerdict = z.infer<typeof judgeVerdictSchema>;

export type Episode = {
  id: string;
  episodeNumber: number;
  normalizedPrompt: string;
  prompt: string;
  factSheet: FactSheet;
  agentResponses: AgentResponses;
  verdict: JudgeVerdict | null;
  consensusMode: "fast_consensus" | "full_debate";
  isFeatured: boolean;
  createdAt: string;
};

export const agentResponseJsonSchema: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["core_pick", "claims", "critique_of_assumptions"],
  properties: {
    core_pick: { type: "string", description: "One-sentence direct answer" },
    claims: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["point", "evidence_quote", "source_id"],
        properties: {
          point: { type: "string", description: "One claim of at most 25 words" },
          evidence_quote: { type: "string", description: "Exact snippet copied from the cited fact_sheet key_facts" },
          source_id: { type: "string", pattern: "^S[0-9]+$" },
        },
      },
    },
    critique_of_assumptions: { type: "string", description: "At most 40 words about date mismatches or weak evidence" },
  },
};

export const judgeVerdictJsonSchema: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["winner", "rationale", "evidence", "bottom_line"],
  properties: {
    winner: { type: "string", enum: ["critic", "strategist", "visionary"] },
    rationale: { type: "string", description: "A decisive, non-neutral explanation in at most 120 words" },
    evidence: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["point", "source_id"],
        properties: {
          point: { type: "string", description: "One verified fact and which agent used it correctly" },
          source_id: { type: "string", pattern: "^S[0-9]+$" },
        },
      },
    },
    bottom_line: {
      type: "array",
      maxItems: 5,
      items: { type: "string", description: "A specific persona drift, unsupported claim, or practical takeaway" },
    },
  },
};

export function normalizePrompt(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseModelJson<T>(text: string, schema: z.ZodType<T>): T {
  const trimmed = text.trim();
  const withoutFence = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : trimmed;
  return schema.parse(JSON.parse(withoutFence));
}

export const AGENT_NAMES: Record<AgentId, string> = {
  critic: "The Brutal Critic",
  strategist: "The Lightweight Strategist",
  visionary: "The Contrarian Visionary",
};

function sourceLink(sourceId: string, factSheet: FactSheet): string {
  const source = factSheet.find((item) => item.source_id === sourceId);
  return source ? `[${sourceId} · ${source.source_name}](${source.url})` : sourceId;
}

const SUPPORT_LABELS = {
  supported: "✅ Supported",
  partly: "🟡 Partly supported",
  not_supported: "❌ Not supported",
} as const;

export function agentResponseToMarkdown(response: AgentResponse, factSheet: FactSheet): string {
  const claims = response.claims.length
    ? response.claims.map((claim) =>
        `- ${claim.point}${claim.support ? ` **${SUPPORT_LABELS[claim.support]}**` : ""}\n  > ${claim.evidence_quote}\n  > ${sourceLink(claim.source_id, factSheet)}`,
      ).join("\n")
    : "- No claim met the live-evidence threshold.";
  return `### Core pick\n${response.core_pick}\n\n### Evidence-backed claims\n${claims}\n\n### Assumption check\n${response.critique_of_assumptions}`;
}

export function judgeVerdictToMarkdown(verdict: JudgeVerdict, factSheet: FactSheet): string {
  const evidence = verdict.evidence.length
    ? verdict.evidence.map((item) => `- ${item.point} — ${sourceLink(item.source_id, factSheet)}`).join("\n")
    : "- No source-backed evidence was available.";
  const bottomLine = verdict.bottom_line.map((item) => `- ${item}`).join("\n");
  return `### 🏆 THE WINNING ANSWER\n**${AGENT_NAMES[verdict.winner]}**\n\n${verdict.rationale}\n\n### 📊 DATA & EVIDENCE\n${evidence}\n\n### 🎯 BOTTOM LINE\n${bottomLine}`;
}
