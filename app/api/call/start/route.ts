import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import twilio from "twilio";
import { groupPhone } from "../../../lib/assistant";
import { hangUp, hasEarlierUnclaimedCall, samePhone } from "../../../lib/calls";
import { isOwner, overDailyLimit } from "../../../lib/beta";
import { callLangColumn, langOf } from "../../../lang";
import { parseCanadianPhone } from "../../../lib/phone";
import { toVoice } from "../../../lib/voices";
import { PRACTICE_PLACE, PRACTICE_PROFILE, PRACTICE_SCENARIO } from "../../../lib/practice";

export const maxDuration = 60;

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
);

const LINE_WAIT_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: Request) {
  let callId: string | null = null;
  let customerSid: string | null = null;
  const lang = langOf(req);
  const t = lang.text;
  try {
    const body = await req.json();
    const { testerKey = "", targetPhone } = body;
    const practice = body.practice === true;
    // 체험 통화의 내용은 서버가 정한다. 화면에서 보낸 문장이나 이름은 쓰지 않는다.
    const {
      scenarioType = "general",
      targetName = "",
      missionOrder,
    } = practice
      ? {
          scenarioType: PRACTICE_SCENARIO,
          targetName: PRACTICE_PLACE,
          missionOrder: t.practice.mission,
        }
      : body;

    if (!targetPhone || !missionOrder) {
      return NextResponse.json(
        { ok: false, error: "targetPhone and missionOrder are required" },
        { status: 400 }
      );
    }

    const cleanTesterKey = String(testerKey || "").trim() || null;

    let profileSnapshot: object | null = practice ? PRACTICE_PROFILE : null;
    if (cleanTesterKey && !practice) {
      const { data: testerProfile } = await supabase
        .from("profiles")
        .select(
          "full_name, first_name_spelling, last_name_spelling, date_of_birth, phone_number, address, extra_notes"
        )
        .eq("tester_key", cleanTesterKey)
        .maybeSingle();

      if (testerProfile) {
        profileSnapshot = testerProfile;
      }
    }

    const callerNumber = process.env.TWILIO_CALLER_NUMBER || "+12362424499";
    const parsed = parseCanadianPhone(targetPhone);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, error: t.server[parsed.reason] }, { status: 400 });
    }
    const formattedTargetPhone = parsed.phone;
    if (samePhone(formattedTargetPhone, callerNumber)) {
      return NextResponse.json(
        { ok: false, error: t.server.ownNumber },
        { status: 400 }
      );
    }

    if (!isOwner(req)) {
      // 기본 프로필은 운영자 본인의 정보이므로, 프로필이 없는 외부인의 통화에는 쓰지 않는다.
      if (!cleanTesterKey || !profileSnapshot) {
        return NextResponse.json(
          { ok: false, error: t.form.needProfile },
          { status: 400 }
        );
      }
      const blocked = await overDailyLimit(supabase, cleanTesterKey, formattedTargetPhone, t.server);
      if (blocked) return NextResponse.json({ ok: false, error: blocked }, { status: 429 });
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || "https://callforme-web-app.vercel.app";

    // 다른 테스터의 통화는 건드리지 않고, 비정상 종료로 남은 오래된 기록만 정리한다.
    await supabase
      .from("calls")
      .update({ status: "completed" })
      .eq("status", "in-progress")
      .lt("created_at", new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());

    const { data: callRecord, error: insertError } = await supabase
      .from("calls")
      .insert({
        tester_key: cleanTesterKey,
        // 프로필이 없는 통화(운영자)는 웹훅이 기본 프로필을 읽어 온다.
        profile_snapshot: { ...(profileSnapshot ?? { default_profile: true }), voice: toVoice(body.voice) },
        scenario_type: scenarioType,
        target_name: targetName,
        target_phone: formattedTargetPhone,
        mission_order: missionOrder,
        status: "in-progress",
        is_taken_over: false,
        ...callLangColumn(lang),
      })
      .select()
      .single();

    if (insertError || !callRecord) {
      return NextResponse.json(
        { ok: false, error: insertError?.message || "Failed to create call record" },
        { status: 500 }
      );
    }

    callId = callRecord.id;

    // AI 회선은 모두 같은 번호로 들어오므로, 앞 통화에 AI가 붙은 뒤에 발신해야 서로 섞이지 않는다.
    const deadline = Date.now() + LINE_WAIT_MS;
    while (await hasEarlierUnclaimedCall(supabase, callRecord)) {
      if (Date.now() > deadline) {
        await supabase
          .from("calls")
          .update({ status: "completed", summary_ko: t.server.busyLineSummary })
          .eq("id", callRecord.id);
        return NextResponse.json(
          { ok: false, error: t.server.busyLine },
          { status: 503 }
        );
      }
      await sleep(700);
    }

    const conferenceName = `callforme_${callRecord.id}`;
    // AI 회선이 붙기 전에 저장되어 있어야 짝을 찾을 수 있다.
    const { error: confError } = await supabase
      .from("calls")
      .update({ conference_name: conferenceName })
      .eq("id", callRecord.id);
    if (confError) throw new Error(confError.message);

    const customerTwiml = `<Response><Dial><Conference startConferenceOnEnter="true" endConferenceOnExit="true" beep="false">${conferenceName}</Conference></Dial></Response>`;
    const customerCall = await client.calls.create({
      to: formattedTargetPhone,
      from: callerNumber,
      twiml: customerTwiml,
      statusCallback: `${appUrl}/api/twilio/voice`,
      statusCallbackEvent: ["completed"],
    });
    customerSid = customerCall.sid;
    await supabase
      .from("calls")
      .update({ customer_call_sid: customerCall.sid })
      .eq("id", callRecord.id);

    const vapiTwiml = `<Response><Dial><Conference startConferenceOnEnter="true" endConferenceOnExit="false" beep="false">${conferenceName}</Conference></Dial></Response>`;
    const vapiLegCall = await client.calls.create({
      to: callerNumber,
      from: callerNumber,
      twiml: vapiTwiml,
    });

    await supabase
      .from("calls")
      .update({ vapi_participant_sid: vapiLegCall.sid })
      .eq("id", callRecord.id);

    return NextResponse.json({
      ok: true,
      call: { ...callRecord, conference_name: conferenceName },
      conferenceName,
      callerNumber: groupPhone(callerNumber),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    // 한쪽만 연결된 채 남지 않도록 정리한다.
    if (customerSid) await hangUp(client, [customerSid]);
    if (callId) {
      await supabase
        .from("calls")
        .update({ status: "completed", summary_ko: t.server.startFailedSummary })
        .eq("id", callId);
    }
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
