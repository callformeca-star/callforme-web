"use client";

import { useState, useSyncExternalStore } from "react";
import ChannelsCard from "../components/ChannelsCard";
import type { ChannelRow } from "../lib/channelStats";
import { ADMIN_KEY_STORAGE, issueLabel, outcomeLabel, OUTCOMES, readAdminKey } from "../lib/feedback";
import { sourceLabel } from "../lib/source";

interface Item {
  id: string;
  call_id: string | null;
  tester_name: string | null;
  outcome: string;
  issue_tags: string[] | null;
  comment: string | null;
  created_at: string;
  call?: {
    target_name: string | null;
    mission_order: string | null;
    summary_ko: string | null;
    duration_seconds: number | null;
    vapi_call_id: string | null;
  };
}
interface RecentCall {
  id: string;
  created_at: string;
  target_name: string | null;
  mission_order: string | null;
  summary_ko: string | null;
  duration_seconds: number | null;
  in_progress: boolean;
  practice: boolean;
  voice: string;
  source: string;
}
interface Data {
  stats: { calls: number; today: number; todayMax: number; people: number; unlimited: string[] };
  feedbacks: Item[];
  recent: RecentCall[];
  channels: ChannelRow[] | null;
  needsTable: boolean;
}
interface Message {
  id: string;
  speaker: string;
  transcript_en: string;
  translation_ko: string | null;
}

const SPEAKER: Record<string, string> = { ai: "AI", user: "본인", remote: "상대방" };
const OUTCOME_COLOR: Record<string, string> = {
  success: "bg-leaf-soft text-leaf-deep",
  partial: "bg-sun-100 text-ink",
  fail: "bg-berry-soft text-berry-deep",
};
const noSubscribe = () => () => {};
const when = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });

// 누르면 그 통화의 대화를 불러와 보여 준다.
function Talk({ messages, onOpen }: { messages?: Message[]; onOpen: () => void }) {
  if (!messages) {
    return (
      <button type="button" onClick={onOpen} className="btn-quiet">
        대화 보기
      </button>
    );
  }
  return (
    <ul className="space-y-2 border-t border-line pt-3 text-sm">
      {messages.length === 0 && <li className="text-soft">기록된 대화가 없어요.</li>}
      {messages.map((m) => (
        <li key={m.id}>
          <b>{SPEAKER[m.speaker] ?? m.speaker}:</b> {m.translation_ko || m.transcript_en}
          {m.translation_ko && <span className="block text-soft">{m.transcript_en}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function AdminPage() {
  const savedKey = useSyncExternalStore(noSubscribe, readAdminKey, () => "");
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const key = typedKey ?? savedKey;
  const [data, setData] = useState<Data | null>(null);
  const [filter, setFilter] = useState("all");
  const [talk, setTalk] = useState<Record<string, Message[]>>({});
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function get(path: string) {
    // 한글 등 헤더에 넣을 수 없는 글자가 있으면 fetch가 예외를 낸다.
    const res = await fetch(path, { cache: "no-store", headers: { "x-admin-key": key.trim() } });
    const json = await res.json();
    if (!res.ok || !json.ok) throw new Error(json.error || "불러오지 못했습니다.");
    return json;
  }

  async function load(e?: React.FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setError("");
    try {
      setData(await get("/api/admin"));
      try {
        window.localStorage.setItem(ADMIN_KEY_STORAGE, key.trim());
      } catch {
        // 저장이 막혀 있으면 다음에 다시 입력하면 된다.
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function openTalk(callId: string) {
    setError("");
    try {
      const json = await get(`/api/admin?callId=${encodeURIComponent(callId)}`);
      setTalk((prev) => ({ ...prev, [callId]: json.messages }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "대화를 불러오지 못했습니다.");
    }
  }

  const shown = (data?.feedbacks ?? []).filter((f) => filter === "all" || f.outcome === filter);

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl space-y-5 px-4 py-8">
      <h1 className="text-2xl font-extrabold">테스터 피드백</h1>

      {!data && (
        <form onSubmit={load} className="card space-y-3">
          <label htmlFor="admin-key" className="field-label">
            운영자 비밀번호
          </label>
          <input
            id="admin-key"
            type="password"
            autoComplete="current-password"
            value={key}
            onChange={(e) => setTypedKey(e.target.value)}
            className="field"
          />
          <button type="submit" disabled={loading || !key.trim()} className="btn-main w-full">
            {loading ? "불러오는 중..." : "피드백 보기"}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-berry-soft p-3 text-sm text-berry-deep">
          {error}
        </p>
      )}

      {data && (
        <>
          <div className="card space-y-3">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                ["테스터", `${data.stats.people}명`],
                ["전체 통화", `${data.stats.calls}통`],
                ["최근 24시간", `${data.stats.today} / ${data.stats.todayMax}통`],
                ["피드백", `${data.feedbacks.length}개`],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt className="text-sm text-soft">{name}</dt>
                  <dd className="text-xl font-extrabold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-soft">
              하루 한도 없는 번호:{" "}
              {data.stats.unlimited.length ? data.stats.unlimited.map((n) => `끝자리 ${n}`).join(", ") : "없음"}
            </p>
          </div>

          <ChannelsCard channels={data.channels} needsTable={data.needsTable} />

          <section className="card">
            <h2 className="text-lg font-bold">최근 통화</h2>
            {data.recent.length === 0 && <p className="mt-2 text-soft">아직 통화가 없어요.</p>}
            <ul className="divide-y divide-line">
              {data.recent.slice(0, showAll ? undefined : 10).map((c) => (
                <li key={c.id} className="space-y-2 py-4">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span
                      className={
                        "rounded-full px-3 py-0.5 font-bold " + (c.practice ? "bg-sun-200" : "bg-leaf-soft text-leaf-deep")
                      }
                    >
                      {c.practice ? "체험" : "실제"}
                    </span>
                    <b>{c.target_name || "업체명 없음"}</b>
                    <span className="text-soft">
                      {[
                        when(c.created_at),
                        c.in_progress ? "통화 중" : c.duration_seconds != null ? `${c.duration_seconds}초` : "연결 안 됨",
                        c.source ? sourceLabel(c.source) : "기록 없음",
                        c.voice,
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </p>
                  {!c.practice && (
                    <p className="whitespace-pre-line text-sm">
                      <b>부탁:</b> {c.mission_order}
                    </p>
                  )}
                  {c.summary_ko && (
                    <p className="whitespace-pre-line text-sm">
                      <b>결과:</b> {c.summary_ko}
                    </p>
                  )}
                  <Talk messages={talk[c.id]} onOpen={() => openTalk(c.id)} />
                </li>
              ))}
            </ul>
            {data.recent.length > 10 && !showAll && (
              <button type="button" onClick={() => setShowAll(true)} className="btn-quiet w-full">
                {data.recent.length - 10}통 더 보기
              </button>
            )}
          </section>

          <h2 className="pt-2 text-lg font-bold">남긴 의견</h2>

          <div className="flex flex-wrap gap-2">
            {[{ value: "all", label: "전체" }, ...OUTCOMES.map((value) => ({ value, label: outcomeLabel(value) }))].map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={filter === o.value}
                onClick={() => setFilter(o.value)}
                className={
                  "rounded-full border-2 px-4 py-1.5 text-sm font-semibold transition " +
                  (filter === o.value
                    ? "border-coral bg-coral-soft text-coral-deep"
                    : "border-line bg-white hover:border-sun-400")
                }
              >
                {o.label}
              </button>
            ))}
            <button type="button" onClick={() => load()} disabled={loading} className="btn-quiet ml-auto">
              {loading ? "불러오는 중..." : "새로고침"}
            </button>
          </div>

          {shown.length === 0 && <p className="card text-soft">아직 피드백이 없어요.</p>}

          {shown.map((f) => (
            <article key={f.id} className="card space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={
                    "rounded-full px-3 py-0.5 font-bold " + (OUTCOME_COLOR[f.outcome] ?? "bg-page")
                  }
                >
                  {outcomeLabel(f.outcome)}
                </span>
                <span className="font-bold">{f.tester_name || "익명"}</span>
                <span className="text-soft">
                  {when(f.created_at)}
                </span>
              </div>

              <p className={"whitespace-pre-line text-lg " + (f.comment ? "" : "text-soft")}>
                {f.comment || "남긴 말 없음"}
              </p>

              {!!f.issue_tags?.length && (
                <p className="text-sm font-semibold text-coral-deep">{f.issue_tags.map((tag) => issueLabel(tag)).join(", ")}</p>
              )}

              {f.call && (
                <div className="space-y-2 rounded-xl bg-page p-3 text-sm">
                  <p>
                    <b>{f.call.target_name || "업체명 없음"}</b>
                    {f.call.duration_seconds != null && ` · ${f.call.duration_seconds}초`}
                  </p>
                  <p className="whitespace-pre-line">
                    <b>부탁:</b> {f.call.mission_order}
                  </p>
                  {f.call.summary_ko && (
                    <p className="whitespace-pre-line">
                      <b>결과:</b> {f.call.summary_ko}
                    </p>
                  )}
                  {f.call.vapi_call_id && (
                    <p className="text-soft">Vapi 통화 ID: {f.call.vapi_call_id}</p>
                  )}
                </div>
              )}

              {f.call_id && <Talk messages={talk[f.call_id]} onOpen={() => openTalk(f.call_id!)} />}
            </article>
          ))}
        </>
      )}
    </main>
  );
}
