import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Text } from "../lang/types";
import { parseCanadianPhone } from "./phone";

// 공개 테스트 동안의 하루(24시간) 통화 한도. Vercel 환경변수로 바꿀 수 있고, 0이면 발신을 멈춘다.
const limit = (name: string, fallback: number) => {
  const raw = process.env[name]?.trim();
  const n = raw ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : fallback;
};
export const dailyLimits = () => ({
  perPerson: limit("BETA_DAILY_PER_PERSON", 5),
  total: limit("BETA_DAILY_TOTAL", 30),
  perNumber: limit("BETA_DAILY_PER_NUMBER", 3),
});

const hash = (v: string) => createHash("sha256").update(v).digest();

// 운영자 비밀번호(ADMIN_KEY)가 12자 미만이거나 없으면 운영자 기능은 모두 잠긴다.
export const ownerKeyReady = () => (process.env.ADMIN_KEY?.trim() ?? "").length >= 12;

export function isOwner(req: Request) {
  const key = process.env.ADMIN_KEY?.trim() ?? "";
  const given = req.headers.get("x-admin-key")?.trim() ?? "";
  return ownerKeyReady() && timingSafeEqual(hash(key), hash(given));
}

// 하루 한도를 적용하지 않는 받는 번호. 운영자 본인 번호(Supabase 기본 프로필의 전화번호)와,
// 환경변수 BETA_UNLIMITED_NUMBERS에 쉼표로 적은 번호다. 저장소가 공개라 번호를 코드에 적지 않는다.
export async function unlimitedNumbers(db: SupabaseClient): Promise<string[]> {
  const { data } = await db.from("profiles").select("phone_number").is("tester_key", null).limit(1).maybeSingle();
  const raw = [data?.phone_number, ...(process.env.BETA_UNLIMITED_NUMBERS ?? "").split(",")];
  return [...new Set(raw.map(parseCanadianPhone).flatMap((p) => (p.ok ? [p.phone] : [])))];
}

// 한도를 넘었으면 테스터에게 보여 줄 문장을, 아니면 null을 돌려준다.
export async function overDailyLimit(
  db: SupabaseClient,
  testerKey: string,
  phone: string,
  t: Text["server"]
) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const max = dailyLimits();
  if (max.total === 0) return t.paused;
  const unlimited = await unlimitedNumbers(db);
  if (unlimited.includes(phone)) return null;

  const { data, error } = await db
    .from("calls")
    .select("tester_key, target_phone")
    .gt("created_at", since)
    .limit(1000);
  if (error) throw new Error(error.message);
  // 한도 없는 번호로 건 시험 통화가 다른 사람의 몫을 쓰지 않게 센다.
  const rows = (data ?? []).filter((r) => !unlimited.includes(r.target_phone));

  if (rows.filter((r) => r.tester_key === testerKey).length >= max.perPerson) {
    return t.perPerson(max.perPerson);
  }
  if (rows.filter((r) => r.target_phone === phone).length >= max.perNumber) {
    return t.perNumber;
  }
  if (rows.length >= max.total) {
    return t.total;
  }
  return null;
}
