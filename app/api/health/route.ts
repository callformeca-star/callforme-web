import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// 로그인 없이 열리는 주소이므로 상태만 알려주고 프로필 내용은 절대 내보내지 않는다.
export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const { error } = await supabase.from("profiles").select("id").limit(1);

  return NextResponse.json({ ok: !error }, { status: error ? 500 : 200 });
}
