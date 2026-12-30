import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { dailyLimits, isOwner } from "../../lib/beta";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function GET(req: Request) {
  if (!isOwner(req)) return fail("비밀번호가 맞지 않습니다.", 401);

  // 피드백이 달린 통화의 대화만 볼 수 있다.
  const callId = new URL(req.url).searchParams.get("callId")?.trim();
  if (callId) {
    const { data: fb } = await supabase
      .from("call_feedbacks")
      .select("id")
      .eq("call_id", callId)
      .limit(1);
    if (!fb?.length) return fail("피드백이 없는 통화입니다.", 404);
    const { data, error } = await supabase
      .from("call_messages")
      .select("id, speaker, transcript_en, translation_ko")
      .eq("call_id", callId)
      .order("created_at", { ascending: true });
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true, messages: data ?? [] });
  }

  const [feedbackRes, callsRes] = await Promise.all([
    supabase
      .from("call_feedbacks")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300),
    // 전화번호와 프로필은 가져오지 않는다.
    supabase
      .from("calls")
      .select(
        "id, tester_key, target_name, scenario_type, mission_order, summary_ko, duration_seconds, vapi_call_id, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  if (feedbackRes.error) return fail(feedbackRes.error.message, 500);
  if (callsRes.error) return fail(callsRes.error.message, 500);

  const calls = callsRes.data ?? [];
  const byId = new Map(calls.map((c) => [c.id, c]));
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;

  return NextResponse.json({
    ok: true,
    stats: {
      calls: calls.length,
      today: calls.filter((c) => new Date(c.created_at).getTime() > dayAgo).length,
      todayMax: dailyLimits().total,
      people: new Set(calls.map((c) => c.tester_key).filter(Boolean)).size,
    },
    feedbacks: (feedbackRes.data ?? []).map((f) => {
      const c = f.call_id ? byId.get(f.call_id) : undefined;
      return {
        id: f.id,
        call_id: f.call_id,
        tester_name: f.tester_name,
        outcome: f.outcome,
        issue_tags: f.issue_tags,
        comment: f.comment,
        created_at: f.created_at,
        call: c && {
          target_name: c.target_name,
          mission_order: c.mission_order,
          summary_ko: c.summary_ko,
          duration_seconds: c.duration_seconds,
          vapi_call_id: c.vapi_call_id,
        },
      };
    }),
  });
}
