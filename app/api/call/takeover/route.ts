import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import twilio from "twilio";
import {
  getClientName,
  takeoverEndedNote,
  takeoverReturnLine,
  takeoverStartedNote,
  type ProfileSnapshot,
} from "../../../lib/assistant";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ctl(url: string, body: Record<string, unknown>) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    throw new Error(`control ${String(body.type)} failed: ${r.status} ${await r.text()}`);
  }
}

export async function POST(req: Request) {
  try {
    const { callId } = await req.json();
    if (!callId) {
      return NextResponse.json({ ok: false, error: "callId is required" }, { status: 400 });
    }

    const { data: callRow, error: dbError } = await supabase
      .from("calls")
      .select(
        "id, vapi_call_id, vapi_control_url, conference_name, user_participant_sid, is_taken_over, mission_order, profile_snapshot"
      )
      .eq("id", callId)
      .single();

    if (dbError || !callRow) {
      return NextResponse.json({ ok: false, error: "Call not found" }, { status: 404 });
    }

    const { fullName, firstName } = getClientName(
      callRow.profile_snapshot as ProfileSnapshot | null
    );

    const nextTakenOver = !Boolean(callRow.is_taken_over);

    if (callRow.conference_name && callRow.user_participant_sid) {
      const conferences = await twilioClient.conferences.list({
        friendlyName: callRow.conference_name,
        status: "in-progress",
        limit: 1,
      });

      if (conferences.length === 0) {
        return NextResponse.json(
          { ok: false, error: "진행 중인 컨퍼런스 룸이 없습니다. 먼저 전화 걸기를 시작해 주세요." },
          { status: 400 }
        );
      }

      await twilioClient
        .conferences(conferences[0].sid)
        .participants(callRow.user_participant_sid)
        .update({ muted: !nextTakenOver });
    }

    let controlUrl = callRow.vapi_control_url || undefined;
    if (!controlUrl && callRow.vapi_call_id) {
      const vapiRes = await fetch(`https://api.vapi.ai/call/${callRow.vapi_call_id}`, {
        headers: { Authorization: `Bearer ${process.env.VAPI_API_KEY}` },
      });
      if (vapiRes.ok) {
        const vapiData = await vapiRes.json();
        controlUrl = vapiData?.monitor?.controlUrl;
      }
    }

    if (controlUrl) {
      if (nextTakenOver) {
        await ctl(controlUrl, {
          type: "add-message",
          message: {
            role: "system",
            content: takeoverStartedNote(fullName, firstName),
          },
          triggerResponseEnabled: false,
        });
        await ctl(controlUrl, {
          type: "say",
          content: `One moment please, ${firstName} will speak with you directly.`,
          interruptAssistantEnabled: true,
        });
        await sleep(3500);
        await ctl(controlUrl, { type: "control", control: "mute-assistant" });
      } else {
        await ctl(controlUrl, { type: "control", control: "unmute-assistant" });
        await sleep(300);
        await ctl(controlUrl, {
          type: "add-message",
          message: {
            role: "system",
            content: takeoverEndedNote(firstName, callRow.mission_order),
          },
          triggerResponseEnabled: false,
        });
        await ctl(controlUrl, {
          type: "say",
          content: takeoverReturnLine(firstName),
          interruptAssistantEnabled: true,
        });
      }
    }

    await supabase
      .from("calls")
      .update({ is_taken_over: nextTakenOver })
      .eq("id", callId);

    return NextResponse.json({
      ok: true,
      isTakenOver: nextTakenOver,
      muted: nextTakenOver,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Takeover error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
