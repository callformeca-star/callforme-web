import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ctl(url: string, body: Record<string, unknown>) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`control ${String(body.type)} failed: ${r.status} ${await r.text()}`);
}

export async function POST(req: Request) {
  try {
    const { callId, action = "takeover" } = await req.json();
    console.log("[takeover] action:", action, "callId:", callId);
    if (!callId) return NextResponse.json({ ok: false, error: "callId is required" }, { status: 400 });

    const { data: callRow } = await supabase
      .from("calls").select("vapi_call_id, is_taken_over").eq("id", callId).single();
    if (!callRow?.vapi_call_id)
      return NextResponse.json({ ok: false, error: "Vapi call ID not found" }, { status: 404 });

    const vapiRes = await fetch(`https://api.vapi.ai/call/${callRow.vapi_call_id}`, {
      headers: { Authorization: `Bearer ${process.env.VAPI_API_KEY}` },
    });
    const vapiData = await vapiRes.json();
    const controlUrl = vapiData?.monitor?.controlUrl;
    if (vapiData?.status !== "in-progress" || !controlUrl)
      return NextResponse.json({ ok: false, error: "Call not active" }, { status: 400 });

    const isTakeover = !callRow.is_taken_over; // DB 상태 기준 토글 (프론트 action 무시)
    console.log("[takeover] resolved:", isTakeover ? "TAKEOVER" : "RELEASE");

    if (isTakeover) {
      await ctl(controlUrl, {
        type: "add-message",
        message: {
          role: "system",
          content:
            "TAKEOVER STARTED: Dongwoo Go himself is now speaking directly with the agent. " +
            "Until told otherwise, 'user' turns may be Dongwoo's own words, not the agent's. " +
            "Do not respond. You remain Dongwoo's assistant, never the agent.",
        },
        triggerResponseEnabled: false,
      });
      await ctl(controlUrl, {
        type: "say",
        content: "One moment please, Dongwoo will speak with you directly.",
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
          content:
            "TAKEOVER ENDED: Dongwoo has finished speaking. You are again Dongwoo's assistant on this call. " +
            "The other party is the service agent. Do NOT ask anyone for Dongwoo's identity details. " +
            "Continue the original task from where it stands.",
        },
        triggerResponseEnabled: false,
      });
      await ctl(controlUrl, {
        type: "say",
        content: "Thank you. This is Dongwoo's assistant again. Shall we continue with the request?",
        interruptAssistantEnabled: true,
      });
    }

    await supabase.from("calls").update({ is_taken_over: isTakeover }).eq("id", callId);
    return NextResponse.json({ ok: true, muted: isTakeover, isTakenOver: isTakeover });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Takeover error" },
      { status: 500 }
    );
  }
}