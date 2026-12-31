import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { langOf } from "../../lang";
import { OUTCOMES } from "../../lib/feedback";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// 본인이 남긴 피드백만 보여 준다. 전체 목록은 운영자 화면(/admin)에서만 볼 수 있다.
export async function GET(req: Request) {
  const testerKey = new URL(req.url).searchParams.get("testerKey")?.trim();
  if (!testerKey) return NextResponse.json({ ok: true, feedbacks: [] });

  const { data: calls, error: callsError } = await supabase
    .from("calls")
    .select("id")
    .eq("tester_key", testerKey)
    .order("created_at", { ascending: false })
    .limit(100);
  if (callsError) return NextResponse.json({ ok: false, error: callsError.message }, { status: 500 });
  if (!calls?.length) return NextResponse.json({ ok: true, feedbacks: [] });

  const { data, error } = await supabase
    .from("call_feedbacks")
    .select("*")
    .in("call_id", calls.map((c) => c.id))
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, feedbacks: data ?? [] });
}

export async function POST(req: Request) {
  try {
    const { callId, testerKey, testerName, outcome, issueTags, comment } = await req.json();
    if (!OUTCOMES.includes(outcome)) {
      return NextResponse.json({ ok: false, error: langOf(req).text.server.needOutcome }, { status: 400 });
    }

    // 남의 통화에는 피드백을 붙이지 못하게 한다.
    let ownCallId: string | null = null;
    if (callId && testerKey) {
      const { data: owned } = await supabase
        .from("calls")
        .select("id")
        .eq("id", callId)
        .eq("tester_key", String(testerKey))
        .maybeSingle();
      ownCallId = owned?.id ?? null;
    }

    const { data, error } = await supabase
      .from("call_feedbacks")
      .insert({
        call_id: ownCallId,
        tester_name: String(testerName ?? "").trim().slice(0, 40) || langOf(req).text.feedback.anonymous,
        outcome,
        issue_tags: Array.isArray(issueTags) ? issueTags.map(String).slice(0, 10) : [],
        comment: String(comment ?? "").trim().slice(0, 2000),
      })
      .select()
      .single();
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, feedback: data });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Feedback error" },
      { status: 500 }
    );
  }
}
