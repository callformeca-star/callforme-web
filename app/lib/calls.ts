import type { SupabaseClient } from "@supabase/supabase-js";
import type { Twilio } from "twilio";

// 발신 후 이 시간 안에 AI 회선이 붙지 않으면 그 통화는 더 이상 기다리지 않는다.
export const CLAIM_WINDOW_MS = 45_000;

const digits = (v: string) => v.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
export const samePhone = (a: string, b: string) => digits(a) === digits(b);

// 먼저 발신했지만 아직 AI가 붙지 않은 통화가 있는지 확인한다.
export async function hasEarlierUnclaimedCall(
  db: SupabaseClient,
  me: { id: string; created_at: string }
) {
  const { data, error } = await db
    .from("calls")
    .select("id, created_at")
    .eq("status", "in-progress")
    .is("vapi_call_id", null)
    .gt("created_at", new Date(Date.now() - CLAIM_WINDOW_MS).toISOString())
    .lte("created_at", me.created_at)
    .neq("id", me.id)
    .limit(50);
  if (error) throw new Error(error.message);
  // 같은 순간에 만들어진 통화는 id로 순서를 정해 둘이 동시에 발신하지 않게 한다.
  return (data ?? []).some((c) => c.created_at !== me.created_at || c.id < me.id);
}

// AI 회선을 자기 통화에 묶는다. 발신은 한 번에 하나씩만 대기하므로 가장 오래된 것이 짝이다.
export async function claimCall(db: SupabaseClient, vapiCallId: string) {
  const { data: mine } = await db
    .from("calls")
    .select("*")
    .eq("vapi_call_id", vapiCallId)
    .maybeSingle();
  if (mine) return mine;

  const { data: waiting } = await db
    .from("calls")
    .select("id")
    .eq("status", "in-progress")
    .is("vapi_call_id", null)
    .not("conference_name", "is", null)
    .gt("created_at", new Date(Date.now() - CLAIM_WINDOW_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!waiting) return null;

  const { data: claimed } = await db
    .from("calls")
    .update({ vapi_call_id: vapiCallId })
    .eq("id", waiting.id)
    .is("vapi_call_id", null)
    .select("*")
    .maybeSingle();
  return claimed ?? null;
}

// 이미 끝난 회선(21220)이나 없는 회선(20404)은 정상으로 본다.
export async function hangUp(client: Twilio, sids: (string | null | undefined)[]) {
  const targets = [...new Set(sids.filter((s): s is string => Boolean(s)))];
  const results = await Promise.allSettled(
    targets.map((sid) => client.calls(sid).update({ status: "completed" }))
  );
  const failed = results.filter(
    (r) =>
      r.status === "rejected" &&
      ![21220, 20404].includes(Number((r.reason as { code?: number })?.code))
  ).length;
  return { attempted: targets.length, failed };
}
