import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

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

    await supabase
      .from("calls")
      .update({ is_taken_over: isTakeover })
      .eq("id", callId);

    if (isTakeover) {
      await fetch(controlUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "control",
          control: "mute-assistant",
        }),
      });
    } else {
      await fetch(controlUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "control",
          control: "unmute-assistant",
        }),
      });

      await new Promise((r) => setTimeout(r, 300));

      await fetch(controlUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "add-message",
          triggerResponseEnabled: true,
          message: {
            role: "system",
            content:
              "ROLE REMINDER: You are the personal phone assistant calling ON BEHALF OF Dongwoo Go. You are NOT the customer service agent. The recent speech claiming to be Dongwoo Go was Dongwoo Go himself speaking directly on the line. Now Dongwoo Go has handed the call back to you. Speak out loud right now to the customer service representative to confirm Dongwoo has finished speaking and continue the original mission.",
          },
        }),
      });
    }

    return NextResponse.json({ ok: true, muted: isTakeover });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Takeover error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}