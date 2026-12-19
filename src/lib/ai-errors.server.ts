import { OpenRouterError } from "./openrouter.server";

/** Safe recovery instructions; never expose provider payloads or credentials. */
export function aiFailureMessage(error: unknown, fallback: string): string {
  if (!(error instanceof OpenRouterError)) return fallback;
  switch (error.code) {
    case "payment":
      return "OpenRouter rejected the request because of a key or account restriction. The selected models are free, but the site owner needs to review the OpenRouter key settings. Saved episodes remain available.";
    case "permission":
      return "OpenRouter blocked this model or request. The site owner needs to review model access and privacy settings before trying again.";
    case "authentication":
    case "configuration":
      return "The OpenRouter connection needs attention from the site owner. Saved episodes remain available.";
    case "not_found":
      return "This free model is no longer available through OpenRouter. The site owner needs to select a replacement; saved episodes remain available.";
    case "invalid_request":
      return "The free model rejected the request format. The site owner needs to review its model configuration; no automatic retry is running.";
    case "rate_limited":
      return "OpenRouter's free-model service is busy or a request allowance has been reached. Please wait before submitting another question; no automatic retry is running.";
    case "timeout":
    case "network":
      return "The OpenRouter request could not be confirmed as complete. It may already have started; no automatic retry is running.";
    case "truncated":
      return "The model stopped before completing a validated answer. No automatic retry is running.";
    case "provider":
    case "invalid_response":
      return fallback;
    default:
      return fallback;
  }
}
