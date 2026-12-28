import { describe, expect, it } from "vitest";
import { isOverLimit, visitorHash, withinCallLimits } from "./usage-limit.server";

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

describe("paid model call caps", () => {
  it("stops at the visitor cap and at the site cap", () => {
    expect(withinCallLimits(40, 200)).toBe(true);
    expect(withinCallLimits(41, 1)).toBe(false);
    expect(withinCallLimits(1, 201)).toBe(false);
  });
});
