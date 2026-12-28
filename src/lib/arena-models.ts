import type { AgentId } from "./arena-schemas";

/** Prices are US dollars per million tokens, for prompts up to 100k. */
export type ArenaModel = { id: string; label: string; inputPrice: number; outputPrice: number };

const HAIKU: ArenaModel = { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", inputPrice: 0.1, outputPrice: 0.5 };
const SONNET: ArenaModel = { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", inputPrice: 2, outputPrice: 10 };
const OPUS: ArenaModel = { id: "claude-opus-5-6", label: "Claude Opus 5.6", inputPrice: 4, outputPrice: 20 };

/** Three Claude models of different sizes. The judge is a separate call that sees only the answers. */
export const AGENT_MODELS: Record<AgentId, ArenaModel> = {
  critic: SONNET,
  strategist: HAIKU,
  visionary: OPUS,
};

export const JUDGE_MODEL = SONNET;
export const TRANSLATION_MODEL = SONNET;
export const SUPPORT_MODEL = HAIKU;
