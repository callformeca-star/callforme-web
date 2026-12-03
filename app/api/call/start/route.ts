import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import twilio from "twilio";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      scenarioType = "general",
      targetName = "",
      targetPhone,
      missionOrder,
    } = body;

    if (!targetPhone || !missionOrder) {
      return NextResponse.json(
        { ok: false, error: "targetPhone and missionOrder are required" },
        { status: 400 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .limit(1)
      .single();

    if (profileError || !profile) {
      return NextResponse.json(
        { ok: false, error: "Profile not found in Supabase" },
        { status: 500 }
      );
    }

    const formattedTargetPhone = targetPhone.startsWith("+")
      ? targetPhone
      : `+1${targetPhone.replace(/\D/g, "")}`;

    const callerNumber = process.env.TWILIO_CALLER_NUMBER || "+12362424499";
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || "https://callforme-web-app.vercel.app";

    await supabase
      .from("calls")
      .update({ status: "completed" })
      .eq("status", "in-progress");

    const { data: callRecord, error: insertError } = await supabase
      .from("calls")
      .insert({
        scenario_type: scenarioType,
        target_name: targetName,
        target_phone: formattedTargetPhone,
        mission_order: missionOrder,
        status: "in-progress",
        is_taken_over: false,
      })
      .select()
      .single();

    if (insertError || !callRecord) {
      return NextResponse.json(
        { ok: false, error: insertError?.message || "Failed to create call record" },
        { status: 500 }
      );
    }

    const conferenceName = `callforme_${callRecord.id}`;

    const customerTwiml = `<Response><Dial><Conference startConferenceOnEnter="true" endConferenceOnExit="true" beep="false">${conferenceName}</Conference></Dial></Response>`;
    const customerCall = await client.calls.create({
      to: formattedTargetPhone,
      from: callerNumber,
      twiml: customerTwiml,
      statusCallback: `${appUrl}/api/twilio/voice`,
      statusCallbackEvent: ["completed"],
    });

    const vapiTwiml = `<Response><Dial><Conference startConferenceOnEnter="true" endConferenceOnExit="false" beep="false">${conferenceName}</Conference></Dial></Response>`;
    const vapiLegCall = await client.calls.create({
      to: callerNumber,
      from: callerNumber,
      twiml: vapiTwiml,
    });

    await supabase
      .from("calls")
      .update({
        conference_name: conferenceName,
        customer_call_sid: customerCall.sid,
        vapi_participant_sid: vapiLegCall.sid,
      })
      .eq("id", callRecord.id);

    return NextResponse.json({
      ok: true,
      call: { ...callRecord, conference_name: conferenceName },
      conferenceName,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}