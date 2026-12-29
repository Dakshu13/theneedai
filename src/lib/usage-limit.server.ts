import { createHash } from "node:crypto";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";

/** Default number of new (uncached) debates one visitor may start per rolling 24 hours. */
export const DEFAULT_DAILY_LIMIT = 20;

export function dailyLimit(): number {
  const raw = Number(process.env["ARENA_DAILY_LIMIT"]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_DAILY_LIMIT;
}

/** Hash the visitor so no raw IP is stored. Keyed on IP only: browser labels are free to change. */
export function visitorHash(ip: string): string {
  return createHash("sha256").update(`theneed.ai|${ip}`).digest("hex");
}

/** Prefer the address set by the edge; X-Forwarded-For can be supplied by the caller. */
function visitorIp(): string {
  return getRequestHeader("cf-connecting-ip") ?? getRequestIP({ xForwardedFor: true }) ?? "unknown";
}

export function isOverLimit(usedInWindow: number, limit: number): boolean {
  return usedInWindow >= limit;
}

/** Records one debate for this visitor, or returns false when the daily limit is reached. */
export async function consumeDebateQuota(): Promise<boolean> {
  const hash = visitorHash(visitorIp());
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await supabaseAdmin
    .from("usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("client_hash", hash)
    .gte("created_at", since);
  if (error) {
    console.error(error);
    return true; // fail open so a logging hiccup never blocks the demo
  }
  if (isOverLimit(count ?? 0, dailyLimit())) return false;
  const { error: insertError } = await supabaseAdmin
    .from("usage_logs")
    .insert({ client_hash: hash });
  if (insertError) console.error(insertError);
  return true;
}

/** Every model call costs money, so both caps are enforced on the server. */
export const VISITOR_CALL_LIMIT = 20;
export const SITE_CALL_LIMIT = 40;

export function withinCallLimits(visitorCalls: number, siteCalls: number): boolean {
  return visitorCalls <= VISITOR_CALL_LIMIT && siteCalls <= SITE_CALL_LIMIT;
}

/** Records one model call. Fails closed: if usage cannot be checked, nothing is spent. */
export async function consumeModelCall(): Promise<boolean> {
  const hash = `call:${visitorHash(visitorIp())}`;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const logs = () =>
    supabaseAdmin
      .from("usage_logs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since);
  const site = await logs().like("client_hash", "call:%");
  const visitor = await logs().eq("client_hash", hash);
  if (site.error || visitor.error) return false;
  if (!withinCallLimits((visitor.count ?? 0) + 1, (site.count ?? 0) + 1)) return false;
  const { error } = await supabaseAdmin.from("usage_logs").insert({ client_hash: hash });
  return !error;
}
