import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import twilio from "twilio";
import { callLang } from "../../../lang";
import { hangUp } from "../../../lib/calls";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// 상대방 회선이 끝나면(거절, 통화 중, 무응답 포함) 남은 회선을 정리한다.
async function handleCustomerLegEnded(callSid: string, callStatus: string) {
  const { data: row } = await supabase
    .from("calls")
    .select("*")
    .eq("customer_call_sid", callSid)
    .maybeSingle();
  if (!row) return;

  const t = callLang(row).text.server;
  const missed: Record<string, string> = {
    "no-answer": t.noAnswer,
    busy: t.lineBusy,
    failed: t.failed,
    canceled: t.canceled,
  };
  const update: Record<string, string> = {};
  if (row.status === "in-progress") update.status = "completed";
  if (missed[callStatus] && !row.summary_ko) update.summary_ko = missed[callStatus];
  if (Object.keys(update).length > 0) {
    await supabase.from("calls").update(update).eq("id", row.id);
  }

  const client = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);
  await hangUp(client, [row.vapi_participant_sid, row.user_participant_sid]);
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const callId = String(formData.get("callId") ?? "").trim();
    const callSid = String(formData.get("CallSid") ?? "").trim();

    const callStatus = String(formData.get("CallStatus") ?? "").trim();

    // 발신 시 등록한 상태 콜백. 브라우저 연결 요청에는 항상 callId가 있다.
    if (!callId && ["completed", "no-answer", "busy", "failed", "canceled"].includes(callStatus)) {
      await handleCustomerLegEnded(callSid, callStatus);
      return new NextResponse(null, { status: 204 });
    }

    const VoiceResponse = twilio.twiml.VoiceResponse;
    const twiml = new VoiceResponse();

    let conferenceName = "";

    if (callId) {
      const { data } = await supabase
        .from("calls")
        .select("conference_name")
        .eq("id", callId)
        .single();
      conferenceName = data?.conference_name ?? "";
    }

    if (!conferenceName) {
      twiml.say("No active conference room was found.");
      twiml.hangup();
      return new NextResponse(twiml.toString(), {
        headers: { "Content-Type": "text/xml" },
      });
    }

    const dial = twiml.dial();
    dial.conference(
      {
        startConferenceOnEnter: false,
        endConferenceOnExit: false,
        muted: true,
        beep: "false",
      },
      conferenceName
    );

    if (callSid) {
      await supabase
        .from("calls")
        .update({ user_participant_sid: callSid })
        .eq("conference_name", conferenceName);
    }

    return new NextResponse(twiml.toString(), {
      headers: { "Content-Type": "text/xml" },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Voice TwiML error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
