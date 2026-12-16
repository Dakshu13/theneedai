import { describe, expect, it } from "vitest";
import { NetworkError, PaymentRequiredError, PermissionDeniedError, RateLimitError } from "@lovable.dev/ai-gateway";
import { aiFailureMessage } from "./ai-errors.server";

describe("AI failure recovery", () => {
  it("identifies exhausted credits without calling them a rate limit", () => {
    const message = aiFailureMessage(new PaymentRequiredError("private provider detail"), "fallback");
    expect(message).toContain("site owner needs to add AI credits");
    expect(message).toContain("Saved episodes remain available");
    expect(message).not.toContain("private provider detail");
  });
  it("requires owner recovery for an access denial", () => {
    expect(aiFailureMessage(new PermissionDeniedError("private"), "fallback")).toContain("review AI access settings");
  });
  it("does not promise an automatic retry after rate limiting", () => {
    expect(aiFailureMessage(new RateLimitError("private"), "fallback")).toContain("no automatic retry");
  });
  it("warns that ambiguous requests may already have started", () => {
    expect(aiFailureMessage(new NetworkError("private", { outcome: "unknown" }), "fallback")).toContain("may already have started");
  });
  it("treats validation errors as application failures", () => {
    expect(aiFailureMessage(new Error("private"), "Validation failed.")).toBe("Validation failed.");
  });
});