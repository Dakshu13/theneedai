import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_MODELS, JUDGE_MODEL, TRANSLATION_MODEL } from "./arena-models";
import { OpenRouterError, openRouterText } from "./openrouter.server";
import { agentResponseJsonSchema } from "./arena-schemas";

const responseWith = (text: string) => new Response(JSON.stringify({
  choices: [{ message: { content: text }, finish_reason: "stop" }],
}), { status: 200, headers: { "Content-Type": "application/json" } });

describe("OpenRouter free-model configuration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("uses three distinct, explicit free variants", () => {
    const ids = Object.values(AGENT_MODELS).map((model) => model.id);
    expect(new Set(ids).size).toBe(3);
    expect(new Set(ids.map((id) => id.split("/")[0])).size).toBe(3);
    expect(ids.every((id) => id.endsWith(":free"))).toBe(true);
  });

  it("keeps judging and translations on free variants too", () => {
    expect(JUDGE_MODEL.id.endsWith(":free")).toBe(true);
    expect(TRANSLATION_MODEL.id.endsWith(":free")).toBe(true);
  });

  it("refuses a paid model before sending any request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(openRouterText({
      model: { ...AGENT_MODELS.critic, id: "nvidia/nemotron-paid" },
      system: "Answer.",
      user: "Question",
      maxTokens: 1000,
    })).rejects.toMatchObject({ code: "configuration" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the secure connection and strict JSON for a supporting model", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_OPENROUTER_2_API_KEY", "test-connection-key");
    const fetchMock = vi.fn().mockResolvedValue(responseWith('{"core_pick":"ok"}'));
    vi.stubGlobal("fetch", fetchMock);

    await expect(openRouterText({
      model: AGENT_MODELS.critic,
      system: "Answer with JSON.",
      user: "Question",
      schema: agentResponseJsonSchema,
      schemaName: "debater_response",
      maxTokens: 6000,
    })).resolves.toBe('{"core_pick":"ok"}');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("connector-gateway.lovable.dev/udc_openrouter_2/chat/completions");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-gateway-key");
    expect(headers.get("X-Connection-Api-Key")).toBe("test-connection-key");
    const body = JSON.parse(init.body as string) as {
      model: string;
      response_format: { type: string };
    };
    expect(body.model).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(body.response_format.type).toBe("json_schema");
  });

  it("uses JSON object mode when a free model lacks strict structured output", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_OPENROUTER_2_API_KEY", "test-connection-key");
    const fetchMock = vi.fn().mockResolvedValue(responseWith("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await openRouterText({
      model: AGENT_MODELS.visionary,
      system: "Answer with JSON.",
      user: "Question",
      schema: agentResponseJsonSchema,
      schemaName: "debater_response",
      maxTokens: 6000,
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { response_format: { type: string } };
    expect(body.response_format.type).toBe("json_object");
  });

  it("preserves a free-model rate-limit status for safe recovery guidance", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_OPENROUTER_2_API_KEY", "test-connection-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("limited", { status: 429 })));
    const consoleMock = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const request = openRouterText({
      model: AGENT_MODELS.strategist,
      system: "Answer.",
      user: "Question",
      maxTokens: 1000,
    });
    await expect(request).rejects.toMatchObject({ code: "rate_limited", status: 429 });
    consoleMock.mockRestore();
  });

  it("rejects truncated responses instead of returning partial answers", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_OPENROUTER_2_API_KEY", "test-connection-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "partial" }, finish_reason: "length" }],
    }), { status: 200 })));
    await expect(openRouterText({
      model: AGENT_MODELS.critic,
      system: "Answer.",
      user: "Question",
      maxTokens: 1000,
    })).rejects.toMatchObject({ code: "truncated" });
  });

  it("handles a connection that closes while reading the answer as an unknown outcome", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_OPENROUTER_2_API_KEY", "test-connection-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockRejectedValue(new TypeError("connection closed")),
    }));
    await expect(openRouterText({
      model: AGENT_MODELS.critic,
      system: "Answer.",
      user: "Question",
      maxTokens: 1000,
    })).rejects.toMatchObject({ code: "network" });
  });

  const streamedRequest = (events: string[], interrupted = false) => {
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_OPENROUTER_2_API_KEY", "test-connection-key");
    const encoded = new TextEncoder().encode(events.join("\r\n"));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Split inside a data event, as happens on real network connections.
        controller.enqueue(encoded.slice(0, 17));
        controller.enqueue(encoded.slice(17));
        if (interrupted) controller.error(new TypeError("connection closed"));
        else controller.close();
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(stream, {
      headers: { "Content-Type": "text/event-stream" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    return { fetchMock, request: openRouterText({
      model: AGENT_MODELS.critic, system: "Answer.", user: "Question", maxTokens: 1000,
    }) };
  };

  it("reads split streaming events and keep-alives without merging words", async () => {
    const { request, fetchMock } = streamedRequest([
      ": OPENROUTER PROCESSING", "",
      'data: {"choices":[{"delta":{"content":"Verified "},"finish_reason":null}]}', "",
      'data: {"choices":[{"delta":{"content":"answer"},"finish_reason":"stop"}]}', "",
      "data: [DONE]", "",
    ]);
    await expect(request).resolves.toBe("Verified answer");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string).stream).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a stream with no completion marker without retrying", async () => {
    const { request, fetchMock } = streamedRequest([
      'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":null}]}', "",
    ]);
    await expect(request).rejects.toMatchObject({ code: "network" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("preserves provider rate limits received inside a stream", async () => {
    const { request } = streamedRequest(['data: {"error":{"code":429}}', ""]);
    await expect(request).rejects.toMatchObject({ code: "rate_limited", status: 429 });
  });

  it("rejects a token-boundary failure received inside a stream", async () => {
    const { request } = streamedRequest([
      'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":"length"}]}', "",
    ]);
    await expect(request).rejects.toMatchObject({ code: "truncated" });
  });

  it("rejects a provider error on a non-streaming choice", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("UDC_OPENROUTER_2_API_KEY", "test-connection-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "partial" }, error: { code: 503 }, finish_reason: "error" }],
    }))));
    await expect(openRouterText({
      model: AGENT_MODELS.critic, system: "Answer.", user: "Question", maxTokens: 1000,
    })).rejects.toMatchObject({ code: "provider", status: 503 });
  });
});
