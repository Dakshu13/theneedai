import { describe, expect, it } from "vitest";
import { isOverLimit, visitorHash } from "./usage-limit.server";

describe("daily visitor limit", () => {
  it("allows questions below the limit and blocks at the limit", () => {
    expect(isOverLimit(19, 20)).toBe(false);
    expect(isOverLimit(20, 20)).toBe(true);
  });
  it("never stores the raw IP", () => {
    const h = visitorHash("203.0.113.7", "ua");
    expect(h).not.toContain("203.0.113.7");
    expect(h).toBe(visitorHash("203.0.113.7", "ua"));
  });
});
