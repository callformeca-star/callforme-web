import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function postControl(controlUrl: string, body: Record<string, unknown>) {
  const res = await fetch(controlUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Vapi control failed (${res.status}): ${text}`);
  }
  return text;
}

export async function POST(req: Request) {
  try {
    const { callId, action = "takeover" } = await req.json();
    if (!callId) {
      return NextResponse.json({ ok: false, error: "callId is required" }, { status: 400 });
    }

    const { data: callRow, error: dbError } = await supabase
      .from("calls")
      .select("vapi_call_id")
      .eq("id", callId)
      .single();

    if (dbError || !callRow?.vapi_call_id) {
      return NextResponse.json({ ok: false, error: "Vapi call ID not found" }, { status: 404 });
    }

    const vapiRes = await fetch(`https://api.vapi.ai/call/${callRow.vapi_call_id}`, {
      headers: { Authorization: `Bearer ${process.env.VAPI_API_KEY}` },
    });
    const vapiData = await vapiRes.json();
    const controlUrl = vapiData?.monitor?.controlUrl;

    if (!controlUrl) {
      return NextResponse.json({ ok: false, error: "Control URL unavailable" }, { status: 400 });
    }

    const isTakeover = action === "takeover";

    if (isTakeover) {
      await postControl(controlUrl, {
        type: "control",
        control: "mute-assistant",
      });
    } else {
      // 1. 음소거 해제
      await postControl(controlUrl, {
        type: "control",
        control: "unmute-assistant",
      });
      await new Promise((r) => setTimeout(r, 200));

      // 2. 복귀 음성을 즉시 재생해 통화 오디오 스트림 활성화
      await postControl(controlUrl, {
        type: "say",
        message: "I am back on the line for Dongwoo Go.",
        endCallAfterSpoken: false,
      });
      await new Promise((r) => setTimeout(r, 200));

      // 3. 상대방의 말과 현재 미션에 맞춰 즉시 응답 생성 유도
      await postControl(controlUrl, {
        type: "add-message",
        triggerResponseEnabled: true,
        message: {
          role: "user",
          content:
            "[System instruction: You have just resumed the call for Dongwoo Go. Respond immediately and naturally to whatever the other person just said or asked, then continue completing the mission.]",
        },
      });
    }

    return NextResponse.json({ ok: true, muted: isTakeover });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Takeover error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}