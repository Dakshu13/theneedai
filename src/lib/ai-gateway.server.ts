import {
  streamChatCompletion,
  streamMessage,
  streamResponse,
} from "@lovable.dev/ai-gateway";

type StructuredCall = {
  system: string;
  user: string;
  schema?: Record<string, unknown>;
  schemaName?: string;
};

/** Stream a complete Responses API result. Astra rejects temperature/top_p/max_tokens. */
export async function astraText(
  opts: StructuredCall & { effort: "low" | "medium" | "high" },
): Promise<string> {
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    instructions: opts.system,
    input: opts.user,
    reasoning: { effort: opts.effort, summary: "auto" },
    ...(opts.schema && opts.schemaName
      ? {
          text: {
            format: {
              type: "json_schema" as const,
              name: opts.schemaName,
              schema: opts.schema,
              strict: true,
            },
          },
        }
      : {}),
  });
  let text = "";
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") text += event.delta;
    if ((event.type as string) === "response.incomplete" || (event.type as string) === "response.failed") {
      throw new Error("The model ended before completing its response.");
    }
  }
  return text.trim();
}

/** Stream a complete native Claude Messages result with optional strict JSON output. */
export async function claudeText(opts: StructuredCall): Promise<string> {
  const stream = await streamMessage({
    model: "anthropic/claude-sonnet-5",
    max_tokens: 16000,
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
    ...(opts.schema
      ? { output_config: { format: { type: "json_schema" as const, schema: opts.schema } } }
      : {}),
  });
  let text = "";
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      text += event.delta.text;
    }
  }
  return text.trim();
}

/** Stream a complete Gemini Chat Completions result with optional strict JSON output. */
export async function geminiText(opts: StructuredCall): Promise<string> {
  const stream = await streamChatCompletion({
    model: "google/gemini-3.8-flash",
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    ...(opts.schema && opts.schemaName
      ? {
          response_format: {
            type: "json_schema" as const,
            json_schema: {
              name: opts.schemaName,
              schema: opts.schema,
              strict: true,
            },
          },
        }
      : {}),
  });
  let text = "";
  let truncated = false;
  for await (const event of stream) {
    for (const choice of event.choices) {
      if (choice.delta.content) text += choice.delta.content;
      if (choice.finish_reason === "length") truncated = true;
    }
  }
  if (truncated) throw new Error("The model reached its output boundary before finishing.");
  return text.trim();
}
