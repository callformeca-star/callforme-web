import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { dailyLimits, isOwner, ownerKeyReady, unlimitedNumbers } from "../../lib/beta";
import { channelStats } from "../../lib/channelStats";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

// Supabase는 한 번에 1000줄까지만 주므로 나눠 받는다.
const PAGE = 1000;
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>
) {
  const rows: T[] = [];
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) return { rows, error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) break;
  }
  return { rows, error: null };
}

export async function GET(req: Request) {
  if (!isOwner(req)) {
    // 비밀번호를 정하지 않았거나 너무 짧으면 무엇을 입력해도 열리지 않으므로 이유를 알려 준다.
    if (!ownerKeyReady()) {
      return fail("Vercel에 저장된 ADMIN_KEY가 없거나 12자보다 짧아요. 12자 이상으로 바꾸고 다시 배포해 주세요.", 401);
    }
    return fail("비밀번호가 맞지 않습니다.", 401);
  }

  // 화면에 "개발자가 내용을 확인할 수 있어요"라고 알린 범위에서 대화를 보여 준다.
  const callId = new URL(req.url).searchParams.get("callId")?.trim();
  if (callId) {
    const { data, error } = await supabase
      .from("call_messages")
      .select("id, speaker, transcript_en, translation_ko")
      .eq("call_id", callId)
      .order("created_at", { ascending: true });
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true, messages: data ?? [] });
  }

  const [feedbackRes, callsRes, visitorsRes] = await Promise.all([
    supabase
      .from("call_feedbacks")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300),
    // 전화번호와 프로필은 가져오지 않는다.
    allRows((from, to) =>
      supabase
        .from("calls")
        .select(
          "id, tester_key, target_name, scenario_type, mission_order, summary_ko, duration_seconds, vapi_call_id, created_at, status, practice:profile_snapshot->practice, voice:profile_snapshot->voice"
        )
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)
    ),
    allRows((from, to) =>
      supabase.from("visitors").select("tester_key, source").order("tester_key").range(from, to)
    ),
  ]);
  if (feedbackRes.error) return fail(feedbackRes.error.message, 500);
  if (callsRes.error) return fail(callsRes.error.message, 500);

  const calls = callsRes.rows;
  const sourceOf = new Map(visitorsRes.rows.map((v) => [v.tester_key, v.source]));
  const byId = new Map(calls.map((c) => [c.id, c]));
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;

  return NextResponse.json({
    ok: true,
    stats: {
      calls: calls.length,
      today: calls.filter((c) => new Date(c.created_at).getTime() > dayAgo).length,
      todayMax: dailyLimits().total,
      unlimited: (await unlimitedNumbers(supabase)).map((n) => n.slice(-4)),
      people: new Set(calls.map((c) => c.tester_key).filter(Boolean)).size,
    },
    // 방문 기록 표가 아직 없어도 피드백은 볼 수 있어야 한다.
    channels: visitorsRes.error ? null : channelStats(visitorsRes.rows, calls),
    needsTable: ["42P01", "PGRST205"].includes(visitorsRes.error?.code ?? ""),
    recent: calls.slice(0, 50).map((c) => ({
      id: c.id,
      created_at: c.created_at,
      target_name: c.target_name,
      mission_order: c.mission_order,
      summary_ko: c.summary_ko,
      duration_seconds: c.duration_seconds,
      in_progress: c.status === "in-progress",
      practice: c.practice === true,
      voice: typeof c.voice === "string" ? c.voice : "",
      source: sourceOf.get(c.tester_key ?? "") ?? "",
    })),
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
