import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cleanSource } from "../../lib/source";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// 어느 링크로 들어왔는지만 한 번 남긴다. 이름, 전화번호, IP는 저장하지 않는다.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const testerKey = String(body?.testerKey ?? "");
  const source = cleanSource(String(body?.source ?? "")) || "direct";
  if (!UUID.test(testerKey)) return NextResponse.json({ ok: false }, { status: 400 });

  const { error } = await supabase
    .from("visitors")
    .upsert({ tester_key: testerKey, source }, { onConflict: "tester_key", ignoreDuplicates: true });
  return NextResponse.json({ ok: !error }, { status: error ? 503 : 200 });
}
