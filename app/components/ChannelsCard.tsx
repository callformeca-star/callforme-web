"use client";

import { useState } from "react";
import { NO_RECORD, VISITORS_SQL, type ChannelRow } from "../lib/channelStats";
import { CHANNELS, cleanSource, linkFor, sourceLabel } from "../lib/source";

const LINKABLE = Object.keys(CHANNELS).filter((c) => !["friend", "app", "direct"].includes(c));

export default function ChannelsCard({
  channels,
  needsTable,
}: {
  channels: ChannelRow[] | null;
  needsTable: boolean;
}) {
  const [channel, setChannel] = useState("kakao");
  const [detail, setDetail] = useState("");
  const [notice, setNotice] = useState("");

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(done);
    } catch {
      setNotice("복사가 막혀 있어요. 글자를 직접 선택해 복사해 주세요.");
    }
  }

  const source = cleanSource(detail.trim() ? `${channel}-${detail}` : channel);
  const link = typeof window === "undefined" ? "" : linkFor(window.location.origin, source);
  // 한글만 적으면 구분할 글자가 남지 않는다.
  const detailLost = detail.trim() !== "" && source === channel;

  return (
    <section className="card space-y-4">
      <h2 className="text-lg font-bold">어디서 왔나</h2>

      {channels ? (
        channels.length === 0 ? (
          <p className="text-soft">아직 방문 기록이 없어요.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right tabular-nums">
              <thead className="text-sm text-soft">
                <tr>
                  <th className="py-1 text-left font-semibold">채널</th>
                  <th className="whitespace-nowrap px-2 font-semibold">방문</th>
                  <th className="whitespace-nowrap px-2 font-semibold">체험</th>
                  <th className="px-2 font-semibold">써본 사람</th>
                  <th className="whitespace-nowrap px-2 font-semibold">통화</th>
                  <th className="pl-2 font-semibold">다시 온 사람</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((c) => (
                  <tr key={c.source} className="border-t border-line">
                    <th scope="row" className="py-2 text-left font-semibold">
                      {c.source === NO_RECORD ? "기록 없음 (나, 이전 테스터)" : sourceLabel(c.source)}
                    </th>
                    <td className="px-2">{c.source === NO_RECORD ? "-" : c.visitors}</td>
                    <td className="px-2">{c.practice}</td>
                    <td className="px-2">{c.callers}</td>
                    <td className="px-2">{c.calls}</td>
                    <td className="pl-2">{c.returned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-sm text-soft">
              &lsquo;체험&rsquo;은 자기 번호로 받아 본 통화 수예요. 나머지는 실제 업체에 건 통화만 세요. &lsquo;다시 온 사람&rsquo;은 이틀 이상 전화를 건 사람이에요. 휴대폰과 컴퓨터를 같이 쓰면 두 명으로
              세요.
            </p>
          </div>
        )
      ) : needsTable ? (
        <div className="space-y-2">
          <p>
            <b>방문 기록을 담을 표를 한 번 만들어야 해요.</b> 아래 내용을 복사해 Supabase의 SQL Editor에 붙여넣고
            Run을 누른 뒤 새로고침하세요.
          </p>
          <pre className="overflow-x-auto rounded-xl bg-page p-3 text-xs">{VISITORS_SQL}</pre>
          <button type="button" className="btn-quiet" onClick={() => copy(VISITORS_SQL, "복사했어요.")}>
            내용 복사
          </button>
        </div>
      ) : (
        <p className="text-berry-deep">방문 기록을 불러오지 못했어요. 새로고침해 주세요.</p>
      )}

      <div className="space-y-3 border-t border-line pt-4">
        <h3 className="font-bold">채널별 링크 만들기</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="channel" className="field-label">
              올릴 곳
            </label>
            <select id="channel" value={channel} onChange={(e) => setChannel(e.target.value)} className="field">
              {LINKABLE.map((c) => (
                <option key={c} value={c}>
                  {CHANNELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="channel-detail" className="field-label">
              구분 이름 (선택, 영문·숫자)
            </label>
            <input
              id="channel-detail"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="예: rent"
              maxLength={20}
              autoCapitalize="none"
              className="field"
            />
          </div>
        </div>
        {detailLost && <p className="text-sm text-berry-deep">구분 이름은 영문이나 숫자로 적어 주세요.</p>}
        <p className="rounded-xl bg-page p-3 text-sm">{link}</p>
        <button
          type="button"
          disabled={detailLost}
          className="btn-main w-full"
          onClick={() => copy(link, `${sourceLabel(source)} 링크를 복사했어요.`)}
        >
          링크 복사
        </button>
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
      </div>
    </section>
  );
}
