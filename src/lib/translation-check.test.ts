import { describe, expect, it } from "vitest";
import { looksLikeLanguage } from "./translation-check";

describe("translation language check", () => {
  it("accepts the right script with English source titles", () => {
    expect(looksLikeLanguage("எக்செல் கற்றுக்கொள்ளுங்கள் [S1 · Excel guide](https://a.example)", "Tamil")).toBe(true);
    expect(looksLikeLanguage("学习 Excel 很有用", "Simplified Chinese")).toBe(true);
    expect(looksLikeLanguage("Lernen Sie zuerst Excel.", "German")).toBe(true);
  });
  it("rejects the wrong script", () => {
    expect(looksLikeLanguage("ولا توفر المقتطفات Excel", "Tamil")).toBe(false);
    expect(looksLikeLanguage("Learn Excel first.", "Tamil")).toBe(false);
    expect(looksLikeLanguage("ولا توفر المقتطفات", "French")).toBe(false);
  });
});
