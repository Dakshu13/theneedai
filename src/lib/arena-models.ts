import type { AgentId } from "./arena-schemas";

export type ArenaModel = { id: string; label: string };

const HAIKU: ArenaModel = { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" };

/** One model, three personas. The judge is a separate call that sees only the answers. */
export const AGENT_MODELS: Record<AgentId, ArenaModel> = {
  critic: HAIKU,
  strategist: HAIKU,
  visionary: HAIKU,
};

export const JUDGE_MODEL = HAIKU;
export const TRANSLATION_MODEL = HAIKU;
