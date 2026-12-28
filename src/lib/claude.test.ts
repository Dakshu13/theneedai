import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_MODELS } from "./arena-models";
import { agentResponseJsonSchema } from "./arena-schemas";
import { apiSchema, claudeText } from "./claude.server";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const call = () => claudeText({ model: AGENT_MODELS.critic, system: "s", user: "u", schema: agentResponseJsonSchema, maxTokens: 100 });

describe("claudeText", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends nothing without a key", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expect(call()).rejects.toMatchObject({ code: "configuration" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns the text block and ignores thinking", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: "{}" }],
    })));
    await expect(call()).resolves.toBe("{}");
  });

  it("rejects a cut-off answer and reports rate limits", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(reply({ stop_reason: "max_tokens", content: [] }))
      .mockResolvedValueOnce(reply({}, 429)));
    await expect(call()).rejects.toMatchObject({ code: "truncated" });
    await expect(call()).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("strips unsupported schema keywords", () => {
    expect(JSON.stringify(apiSchema(agentResponseJsonSchema))).not.toMatch(/maxItems|pattern/);
  });
});
