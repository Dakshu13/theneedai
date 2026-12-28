import { describe, expect, it } from "vitest";
import { ClaudeError } from "./claude.server";
import { aiFailureMessage } from "./ai-errors.server";

describe("AI failure messages", () => {
  it("never shows provider details", () => {
    const message = aiFailureMessage(new ClaudeError("payment", "private detail", 402), "fallback");
    expect(message).toContain("site owner");
    expect(message).not.toContain("private");
  });
  it("asks visitors to wait when rate limited", () => {
    expect(aiFailureMessage(new ClaudeError("rate_limited", "x", 429), "fallback")).toContain("wait");
  });
  it("treats other errors as application failures", () => {
    expect(aiFailureMessage(new Error("private"), "Validation failed.")).toBe("Validation failed.");
  });
});
