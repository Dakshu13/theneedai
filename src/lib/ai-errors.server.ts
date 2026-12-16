import { GatewayError } from "@lovable.dev/ai-gateway";

/** Safe recovery instructions; never expose provider payloads or credentials. */
export function aiFailureMessage(error: unknown, fallback: string): string {
  if (!(error instanceof GatewayError)) return fallback;
  switch (error.code) {
    case "payment_required":
      return "AI credits are unavailable. The site owner needs to add AI credits before new answers can run. Saved episodes remain available.";
    case "permission_denied":
      return "This model is blocked by an AI access policy. The site owner needs to review AI access settings before trying again.";
    case "authentication_error":
    case "configuration_error":
      return "The AI connection needs attention from the site owner. Saved episodes remain available.";
    case "rate_limited":
      return "The AI service is temporarily busy. Please wait before submitting another question; no automatic retry is running.";
    case "network_error":
    case "timeout":
    case "operation_failed":
      return "The AI request could not be confirmed as complete. It may already have started; no automatic retry is running.";
    case "cancelled":
      return "The AI request was cancelled. No automatic retry is running.";
    default:
      return fallback;
  }
}