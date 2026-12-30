import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const testerKey = searchParams.get("testerKey")?.trim();
    const callId = searchParams.get("callId")?.trim();

    if (!testerKey) {
      return NextResponse.json({ ok: true, calls: [], messages: [] });
    }

    if (callId) {
      const { data: ownedCall } = await supabase
        .from("calls")
        .select("id")
        .eq("id", callId)
        .eq("tester_key", testerKey)
        .maybeSingle();

      if (!ownedCall) {
        return NextResponse.json({ ok: true, messages: [] });
      }

      const { data: messages, error } = await supabase
        .from("call_messages")
        .select("*")
        .eq("call_id", callId)
        .order("created_at", { ascending: true });

      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }

      return NextResponse.json({ ok: true, messages: messages ?? [] });
    }

    const { data: calls, error } = await supabase
      .from("calls")
      .select("*")
      .eq("tester_key", testerKey)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, calls: calls ?? [] });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Calls fetch error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
