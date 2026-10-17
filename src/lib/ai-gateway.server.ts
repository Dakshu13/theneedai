import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamText } from "ai";

const LOVABLE_AIG_RUN_ID_HEADER = "X-Lovable-AIG-Run-ID";

/** Request-local fetch wrapper that re-sends the gateway-issued run ID on follow-ups. Never mint IDs in app code. */
export function createLovableAiGatewayRunIdFetch(initialRunId?: string) {
  let runId = initialRunId?.trim() || undefined;
  return {
    getRunId: () => runId,
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (runId && !headers.has(LOVABLE_AIG_RUN_ID_HEADER)) {
        headers.set(LOVABLE_AIG_RUN_ID_HEADER, runId);
      }
      const response = await fetch(input, { ...init, headers });
      runId ??= response.headers.get(LOVABLE_AIG_RUN_ID_HEADER)?.trim() || undefined;
      return response;
    },
  };
}

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1";

/** Streamed gateway call through the Responses API. Astra rejects temperature/top_p/max_tokens — never send them. */
export function astraStream(opts: {
  system: string;
  user: string;
  effort: "low" | "medium" | "high";
}) {
  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAI({
    baseURL: GATEWAY_URL,
    apiKey: process.env["LOVABLE_API_KEY"]!,
    headers: {
      "Lovable-API-Key": process.env["LOVABLE_API_KEY"]!,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
    fetch: runIdFetch.fetch,
  });
  const result = streamText({
    model: provider.responses("openai/gpt-6-astra"),
    instructions: opts.system,
    messages: [{ role: "user", content: opts.user }],
    providerOptions: {
      openai: {
        store: false,
        forceReasoning: true,
        reasoningEffort: opts.effort,
        reasoningSummary: "auto",
        include: ["reasoning.encrypted_content"],
      },
    },
  });
  return { result, getRunId: runIdFetch.getRunId };
}

/** Streamed Claude call through the native Messages API. Always stream; consume result.text server-side. */
export function claudeStream(opts: { system: string; user: string }) {
  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const anthropic = createAnthropic({
    baseURL: GATEWAY_URL,
    apiKey: process.env["LOVABLE_API_KEY"]!,
    headers: { "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });
  const result = streamText({
    model: anthropic("anthropic/claude-sonnet-5"),
    maxOutputTokens: 16000,
    maxRetries: 0,
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
  });
  return { result, getRunId: runIdFetch.getRunId };
}

/** Streamed Gemini call through the OpenAI-compatible Chat Completions endpoint. */
export function geminiStream(opts: { system: string; user: string }) {
  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAICompatible({
    name: "lovable",
    baseURL: GATEWAY_URL,
    apiKey: process.env["LOVABLE_API_KEY"]!,
    headers: {
      "Lovable-API-Key": process.env["LOVABLE_API_KEY"]!,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
    fetch: runIdFetch.fetch,
  });
  const result = streamText({
    model: provider("google/gemini-3.8-flash"),
    maxRetries: 0,
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
  });
  return { result, getRunId: runIdFetch.getRunId };
}
