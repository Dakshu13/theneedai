import type { ArenaModel } from "./arena-models";

const CLAUDE_URL = "https://api.anthropic.com/v1/messages";

type StructuredCall = {
  model: ArenaModel;
  system: string;
  user: string;
  schema?: Record<string, unknown>;
  maxTokens: number;
  onUsage?: (usage: { inputTokens: number; outputTokens: number }) => void;
};

export type ClaudeErrorCode =
  | "configuration"
  | "authentication"
  | "permission"
  | "payment"
  | "invalid_request"
  | "not_found"
  | "rate_limited"
  | "timeout"
  | "network"
  | "provider"
  | "invalid_response"
  | "truncated";

export class ClaudeError extends Error {
  constructor(
    readonly code: ClaudeErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ClaudeError";
  }
}

function errorCodeForStatus(status: number): ClaudeErrorCode {
  if (status === 401) return "authentication";
  if (status === 402) return "payment";
  if (status === 403) return "permission";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status === 504) return "timeout";
  if (status >= 400 && status < 500) return "invalid_request";
  return "provider";
}

/** Structured output rejects some size and pattern keywords; Zod still checks them afterwards. */
export function apiSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(apiSchema);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !["maxItems", "minItems", "pattern", "maxLength", "minLength"].includes(key))
      .map(([key, inner]) => [key, apiSchema(inner)]),
  );
}

/** One request, no automatic retry, and never a partial answer. */
export async function claudeText(opts: StructuredCall): Promise<string> {
  const key = process.env["ANTHROPIC_API_KEY"];
  if (!key) throw new ClaudeError("configuration", "ANTHROPIC_API_KEY is not set.");

  let response: Response;
  try {
    response = await fetch(CLAUDE_URL, {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: opts.model.id,
        max_tokens: opts.maxTokens,
        system: opts.system,
        messages: [{ role: "user", content: opts.user }],
        // Low effort keeps each debate quick and cheap.
        output_config: {
          effort: "low",
          ...(opts.schema ? { format: { type: "json_schema", schema: apiSchema(opts.schema) } } : {}),
        },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ClaudeError(timedOut ? "timeout" : "network", "The Claude request could not be confirmed.");
  }

  if (!response.ok) {
    // Error bodies may echo request content; log only safe metadata.
    await response.body?.cancel().catch(() => undefined);
    console.error(`Claude request failed [${response.status}] for ${opts.model.id}`);
    throw new ClaudeError(errorCodeForStatus(response.status), "Claude rejected the request.", response.status);
  }

  let payload: {
    content?: Array<{ type: string; text?: string }>;
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new ClaudeError("invalid_response", "The Claude response could not be read.");
  }
  opts.onUsage?.({
    inputTokens: payload.usage?.input_tokens ?? 0,
    outputTokens: payload.usage?.output_tokens ?? 0,
  });
  if (payload.stop_reason === "max_tokens") {
    throw new ClaudeError("truncated", "The model reached its output boundary before finishing.");
  }
  if (payload.stop_reason !== "end_turn") {
    throw new ClaudeError("provider", "The model did not finish a usable answer.");
  }
  const text = (payload.content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("")
    .trim();
  if (!text) throw new ClaudeError("invalid_response", "The model returned no usable text.");
  return text;
}
