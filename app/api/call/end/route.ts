import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const callId = body?.callId as string | undefined;

    if (!callId) {
      return NextResponse.json({ ok: false, error: "callId is required" }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const vapiApiKey = process.env.VAPI_API_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json({ ok: false, error: "Missing Supabase env" }, { status: 500 });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const { data: callRow, error: fetchErr } = await supabase
      .from("calls")
      .select("id, vapi_call_id")
      .eq("id", callId)
      .single();

    if (fetchErr || !callRow) {
      return NextResponse.json({ ok: false, error: "Call not found" }, { status: 404 });
    }

    if (callRow.vapi_call_id && vapiApiKey) {
      await fetch(`https://api.vapi.ai/call/${callRow.vapi_call_id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${vapiApiKey}`,
        },
      }).catch(() => null);
    }

    await supabase
      .from("calls")
      .update({ status: "ended" })
      .eq("id", callId);

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to end call";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}