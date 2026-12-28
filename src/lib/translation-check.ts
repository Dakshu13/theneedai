/** Catches a translation that came back in the wrong writing system. */
export function looksLikeLanguage(text: string, language: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  const nonLatin = letters.filter((letter) => !/\p{Script=Latin}/u.test(letter));
  const script =
    language === "Tamil" ? /\p{Script=Tamil}/u
    : language === "Simplified Chinese" ? /\p{Script=Han}/u
    : null;
  // Source titles stay in English, so Latin letters are always allowed.
  if (!script) return nonLatin.length <= letters.length * 0.1;
  const matching = nonLatin.filter((letter) => script.test(letter)).length;
  return matching > 0 && matching >= nonLatin.length * 0.8;
}
