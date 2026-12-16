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
    id: "z-ai/glm-5.3:free",
    label: "GLM 5.3",
    structuredOutputs: true,
  },
  visionary: {
    id: "google/gemma-4-31b-it:free",
    label: "Gemma 4 31B",
    structuredOutputs: false,
  },
};

export const JUDGE_MODEL = AGENT_MODELS.strategist;
export const TRANSLATION_MODEL = AGENT_MODELS.visionary;
