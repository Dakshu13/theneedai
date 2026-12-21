import type { AgentId } from "./arena-schemas";

export type ArenaModel = {
  id: string;
  label: string;
  structuredOutputs: boolean;
};

/** Explicit free variants only: never substitute OpenRouter's paid auto-router. */
export const AGENT_MODELS: Record<AgentId, ArenaModel> = {
  critic: {
    id: "nvidia/nemotron-3.5-super-vl:free",
    label: "Nemotron 3.5 Super VL",
    structuredOutputs: true,
  },
  strategist: {
    id: "liquid/lfm-3-1.7b:free",
    label: "Liquid LFM3 1.7B",
    structuredOutputs: true,
  },
  visionary: {
    id: "recursive/flint-v1.1:free",
    label: "Recursive Flint 1.1",
    structuredOutputs: false,
  },
};

export const JUDGE_MODEL = AGENT_MODELS.critic;
export const TRANSLATION_MODEL = AGENT_MODELS.strategist;
