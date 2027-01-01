import type { SupabaseClient } from "@supabase/supabase-js";
import type { Twilio } from "twilio";
import type { ProfileSnapshot } from "./assistant";
import { hangUp } from "./calls";

// AI가 작별 인사를 했는데 상대가 아무 말 없이 끊지도 않으면 통화가 계속 열려 있다.
// 이 시간 동안 조용하면 서버가 끊는다. 상대는 보통 1~6초 안에 스스로 끊는다.
export const GOODBYE_WAIT_MS = 7_000;

export const isGoodbye = (text: string) =>
  /\b((good)?bye|have a (good|great|nice|lovely|wonderful) (day|one|evening|night|weekend))\W*$/i.test(text);

interface CallRow {
  id: string;
  profile_snapshot: ProfileSnapshot | null;
}

// 마지막 작별 인사의 시각을 적어 둔다. null이면 지운다.
// calls 표에 칸을 늘리지 않으려고 profile_snapshot 안에 둔다.
export async function markGoodbye(db: SupabaseClient, call: CallRow, at: string | null) {
  const { error } = await db
    .from("calls")
    .update({ profile_snapshot: { ...(call.profile_snapshot ?? { default_profile: true }), goodbye_at: at } })
    .eq("id", call.id);
  return !error;
}

// 기다린 뒤에도 그 작별 인사가 마지막 말이면 세 회선을 모두 끊는다.
// 본인이 직접 통화 중이거나, 누가 다시 말했거나, 이미 끝난 통화는 건드리지 않는다.
export async function hangUpIfQuiet(
  db: SupabaseClient,
  client: () => Twilio,
  callId: string,
  at: string,
  waitMs = GOODBYE_WAIT_MS
) {
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  const { data } = await db
    .from("calls")
    .select("status, is_taken_over, profile_snapshot, customer_call_sid, vapi_participant_sid, user_participant_sid")
    .eq("id", callId)
    .maybeSingle();
  if (data?.status !== "in-progress" || data.is_taken_over || data.profile_snapshot?.goodbye_at !== at) return false;

  // AI 회선이 끊기면 Vapi가 평소처럼 요약 보고를 보낸다.
  await hangUp(client(), [data.customer_call_sid, data.vapi_participant_sid, data.user_participant_sid]);
  return true;
}
