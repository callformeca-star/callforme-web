import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import twilio from "twilio";
import { langOf } from "../../../lang";
import { hangUp } from "../../../lib/calls";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const callId = body?.callId as string | undefined;

    if (!callId) {
      return NextResponse.json({ ok: false, error: "callId is required" }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json({ ok: false, error: "Missing Supabase env" }, { status: 500 });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const { data: callRow, error: fetchErr } = await supabase
      .from("calls")
      .select("id, customer_call_sid, vapi_participant_sid, user_participant_sid")
      .eq("id", callId)
      .single();

    if (fetchErr || !callRow) {
      return NextResponse.json({ ok: false, error: "Call not found" }, { status: 404 });
    }

    // 상대방, AI, 브라우저 회선을 모두 끊는다. AI 회선이 끊기면 Vapi가 요약 보고를 보낸다.
    const client = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);
    const { failed } = await hangUp(client, [
      callRow.customer_call_sid,
      callRow.vapi_participant_sid,
      callRow.user_participant_sid,
    ]);

    if (failed > 0) {
      return NextResponse.json(
        { ok: false, error: langOf(req).text.server.endPartly },
        { status: 502 }
      );
    }

    await supabase.from("calls").update({ status: "ended" }).eq("id", callId);

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to end call";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
