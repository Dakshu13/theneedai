import type { AgentId } from "./arena-schemas";

export type ArenaModel = { id: string; label: string };

const HAIKU: ArenaModel = { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" };
const SONNET: ArenaModel = { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6" };
const OPUS: ArenaModel = { id: "claude-opus-5-6", label: "Claude Opus 5.6" };

/** Three Claude models of different sizes. The judge is a separate call that sees only the answers. */
export const AGENT_MODELS: Record<AgentId, ArenaModel> = {
  critic: SONNET,
  strategist: HAIKU,
  visionary: OPUS,
};

export const JUDGE_MODEL = SONNET;
export const TRANSLATION_MODEL = SONNET;
