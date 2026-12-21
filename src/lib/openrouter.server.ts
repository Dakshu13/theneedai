import type { ArenaModel } from "./arena-models";

const OPENROUTER_URL = "https://connector-gateway.lovable.dev/udc_openrouter_2/chat/completions";

type StructuredCall = {
  model: ArenaModel;
  system: string;
  user: string;
  schema?: Record<string, unknown>;
  schemaName?: string;
  maxTokens: number;
  reasoningEffort?: "low" | "high";
};

export type OpenRouterErrorCode =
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

export class OpenRouterError extends Error {
  readonly status: number | undefined;

  constructor(
    readonly code: OpenRouterErrorCode,
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = "OpenRouterError";
    this.status = status;
  }
}

function errorCodeForStatus(status: number): OpenRouterErrorCode {
  if (status === 401) return "authentication";
  if (status === 402) return "payment";
  if (status === 403) return "permission";
  if (status === 404) return "not_found";
  if (status === 408) return "timeout";
  if (status === 429) return "rate_limited";
  if (status >= 400 && status < 500) return "invalid_request";
  return "provider";
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content.map((part) => {
    if (typeof part !== "object" || part === null) return "";
    const text = (part as { text?: unknown }).text;
    return typeof text === "string" ? text : "";
  }).join("").trim();
}

/** One complete OpenRouter chat response; explicit free model IDs prevent paid routing. */
export async function openRouterText(opts: StructuredCall): Promise<string> {
  if (!opts.model.id.endsWith(":free")) {
    throw new OpenRouterError("configuration", "Only explicit free model variants are permitted.");
  }
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["UDC_OPENROUTER_2_API_KEY"];
  if (!gatewayKey || !connectionKey) {
    throw new OpenRouterError("configuration", "The OpenRouter connection is not configured.");
  }

  const schemaInstruction = opts.schema
    ? `\n\nReturn JSON matching this JSON Schema:\n${JSON.stringify(opts.schema)}`
    : "";
  const body: Record<string, unknown> = {
    model: opts.model.id,
    messages: [
      { role: "system", content: `${opts.system}${schemaInstruction}` },
      { role: "user", content: opts.user },
    ],
    max_tokens: opts.maxTokens,
  };
  if (opts.schema && opts.schemaName) {
    body["response_format"] = opts.model.structuredOutputs
      ? {
          type: "json_schema",
          json_schema: { name: opts.schemaName, schema: opts.schema, strict: true },
        }
      : { type: "json_object" };
  }
  if (opts.reasoningEffort) body["reasoning"] = { effort: opts.reasoningEffort };

  let response: Response;
  try {
    response = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${gatewayKey}`,
        "X-Connection-Api-Key": connectionKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new OpenRouterError(
      timedOut ? "timeout" : "network",
      "The OpenRouter request outcome could not be confirmed.",
    );
  }

  if (!response.ok) {
    // Provider bodies may echo request content or credentials; log only safe metadata.
    await response.body?.cancel().catch(() => undefined);
    console.error(`OpenRouter request failed [${response.status}] for ${opts.model.id}`);
    throw new OpenRouterError(
      errorCodeForStatus(response.status),
      "OpenRouter rejected the request.",
      response.status,
    );
  }

  type CompletionPayload = {
    choices?: Array<{
      message?: { content?: unknown };
      finish_reason?: string;
    }>;
    error?: { code?: number | string; message?: string };
  };
  let payload: CompletionPayload;
  try {
    payload = await response.json() as CompletionPayload;
  } catch (error) {
    throw new OpenRouterError(
      error instanceof SyntaxError ? "invalid_response" : "network",
      "The complete OpenRouter response could not be confirmed.",
    );
  }
  if (payload.error) {
    console.error(`OpenRouter returned an unsuccessful response for ${opts.model.id}`);
    const status = Number(payload.error.code);
    throw new OpenRouterError(
      Number.isFinite(status) && status >= 400 ? errorCodeForStatus(status) : "provider",
      "OpenRouter returned an unsuccessful response.",
      Number.isFinite(status) && status >= 400 ? status : undefined,
    );
  }
  const choice = payload.choices?.[0];
  if (choice?.finish_reason === "length") {
    throw new OpenRouterError("truncated", "The model reached its output boundary before finishing.");
  }
  const text = contentText(choice?.message?.content);
  if (!text) throw new OpenRouterError("invalid_response", "The model returned no usable text.");
  return text;
}
