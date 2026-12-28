import { ClaudeError } from "./claude.server";

/** Safe recovery messages; never expose provider payloads or credentials. */
export function aiFailureMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ClaudeError)) return fallback;
  switch (error.code) {
    case "configuration":
    case "authentication":
    case "permission":
    case "payment":
    case "not_found":
    case "invalid_request":
      return "The AI service needs attention from the site owner. Saved debates remain available.";
    case "rate_limited":
      return "The AI service is busy. Please wait a minute and ask again.";
    case "timeout":
    case "network":
      return "The AI request could not be confirmed as complete. Please try again.";
    case "truncated":
      return "The model stopped before completing its answer.";
    default:
      return fallback;
  }
}
