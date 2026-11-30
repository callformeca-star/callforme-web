import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import twilio from "twilio";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const callId = String(formData.get("callId") ?? "").trim();
    const callSid = String(formData.get("CallSid") ?? "").trim();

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
      const { data } = await supabase
        .from("calls")
        .select("id, conference_name")
        .eq("status", "in-progress")
        .order("created_at", { ascending: false })
        .limit(1)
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
