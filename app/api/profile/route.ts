import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { langOf } from "../../lang";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const testerKey = searchParams.get("testerKey")?.trim();
    if (!testerKey) {
      return NextResponse.json({ ok: true, profile: null });
    }

    const { data, error } = await supabase
      .from("profiles")
      .select(
        "tester_key, full_name, first_name_spelling, last_name_spelling, date_of_birth, phone_number, address"
      )
      .eq("tester_key", testerKey)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, profile: data ?? null });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Profile load error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const testerKey = String(body.testerKey ?? "").trim();
    const full_name = String(body.full_name ?? "").trim();
    const first_name_spelling = String(body.first_name_spelling ?? "").trim();
    const last_name_spelling = String(body.last_name_spelling ?? "").trim();
    const date_of_birth = String(body.date_of_birth ?? "").trim();
    const phone_number = String(body.phone_number ?? "").trim();
    const address = String(body.address ?? "").trim();

    if (!testerKey || !full_name) {
      return NextResponse.json(
        { ok: false, error: langOf(req).text.server.needName },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("profiles")
      .upsert(
        {
          tester_key: testerKey,
          full_name,
          first_name_spelling,
          last_name_spelling,
          date_of_birth,
          phone_number,
          address,
        },
        { onConflict: "tester_key" }
      )
      .select(
        "tester_key, full_name, first_name_spelling, last_name_spelling, date_of_birth, phone_number, address"
      )
      .single();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, profile: data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Profile save error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
