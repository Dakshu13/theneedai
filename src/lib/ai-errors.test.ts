import { describe, expect, it } from "vitest";
import { OpenRouterError } from "./openrouter.server";
import { aiFailureMessage } from "./ai-errors.server";

describe("AI failure recovery", () => {
  it("distinguishes an OpenRouter key restriction from a free-model rate limit", () => {
    const message = aiFailureMessage(new OpenRouterError("payment", "private provider detail", 402), "fallback");
    expect(message).toContain("review the OpenRouter key settings");
    expect(message).toContain("Saved episodes remain available");
    expect(message).not.toContain("private provider detail");
  });
  it("requires owner recovery for an access denial", () => {
    expect(aiFailureMessage(new OpenRouterError("permission", "private", 403), "fallback")).toContain("review model access");
  });
  it("does not promise an automatic retry after free-model rate limiting", () => {
    const message = aiFailureMessage(new OpenRouterError("rate_limited", "private", 429), "fallback");
    expect(message).toContain("free-model service is busy or a request allowance");
    expect(message).toContain("no automatic retry");
  });
  it("warns that ambiguous requests may already have started", () => {
    expect(aiFailureMessage(new OpenRouterError("network", "private"), "fallback")).toContain("may already have started");
  });
  it("treats validation errors as application failures", () => {
    expect(aiFailureMessage(new Error("private"), "Validation failed.")).toBe("Validation failed.");
  });
});
