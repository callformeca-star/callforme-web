interface Visitor {
  tester_key: string;
  source: string;
}
interface CallRow {
  tester_key: string | null;
  created_at: string;
  practice?: unknown;
}
export interface ChannelRow {
  source: string;
  visitors: number;
  practice: number;
  callers: number;
  calls: number;
  returned: number;
}

// 방문 기록이 없는 통화(운영자, 기록을 시작하기 전의 테스터)
export const NO_RECORD = "";

const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver" });

export function channelStats(visitors: Visitor[], calls: CallRow[]): ChannelRow[] {
  const rows = new Map<string, ChannelRow>();
  const row = (source: string) => {
    let r = rows.get(source);
    if (!r) rows.set(source, (r = { source, visitors: 0, practice: 0, callers: 0, calls: 0, returned: 0 }));
    return r;
  };

  const sourceOf = new Map(visitors.map((v) => [v.tester_key, v.source]));
  for (const source of sourceOf.values()) row(source).visitors += 1;

  const days = new Map<string, Set<string>>();
  for (const c of calls) {
    const key = c.tester_key ?? "";
    const r = row(sourceOf.get(key) ?? NO_RECORD);
    // 내 번호로 체험한 통화는 실제로 쓴 것과 나눠 센다.
    if (c.practice === true) {
      r.practice += 1;
      continue;
    }
    r.calls += 1;
    if (key) days.set(key, (days.get(key) ?? new Set()).add(day.format(new Date(c.created_at))));
  }
  for (const [key, set] of days) {
    const r = row(sourceOf.get(key) ?? NO_RECORD);
    r.callers += 1;
    if (set.size > 1) r.returned += 1;
  }

  return [...rows.values()].sort(
    (a, b) =>
      Number(a.source === NO_RECORD) - Number(b.source === NO_RECORD) ||
      b.visitors - a.visitors ||
      b.calls - a.calls
  );
}

export const VISITORS_SQL = `create table if not exists public.visitors (
  tester_key text primary key,
  source text not null,
  created_at timestamptz not null default now()
);
alter table public.visitors enable row level security;
revoke all on public.visitors from anon, authenticated;
grant select, insert, update on public.visitors to service_role;
notify pgrst, 'reload schema';`;
