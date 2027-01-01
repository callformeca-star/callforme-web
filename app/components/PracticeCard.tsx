"use client";

import { useState } from "react";
import { useLang } from "../lang/client";

// 내 번호로 체험해 보기. onStart는 실패하면 보여 줄 문장을, 성공하면 빈 문자열을 돌려준다.
export default function PracticeCard({
  busy,
  onStart,
}: {
  busy: boolean;
  onStart: (phone: string) => Promise<string>;
}) {
  const t = useLang().text.practice;
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!phone.trim()) return setError(t.needPhone);
    setError("");
    const failed = await onStart(phone.trim());
    setError(failed);
    if (!failed) setOpen(false);
  }

  return (
    <div className="card">
      <h2 className="text-lg font-bold">{t.title}</h2>
      <p className="mt-1">{t.lead}</p>
      {open ? (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <div>
            <label htmlFor="practice-phone" className="field-label">
              {t.phone}
            </label>
            <input
              id="practice-phone"
              type="text"
              inputMode="tel"
              autoComplete="tel-national"
              autoFocus
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t.phoneExample}
              className="field"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-berry-soft p-3 text-sm text-berry-deep">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn-main w-full">
            {busy ? t.calling : t.start}
          </button>
          <p className="text-sm text-soft">{t.note}</p>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="btn-quiet mt-3 w-full py-3">
          {t.open}
        </button>
      )}
    </div>
  );
}

// 체험 통화 중에 어디서 전화가 오는지 알려 준다.
export function PracticeGuide({ from }: { from: string }) {
  const t = useLang().text.practice;
  return (
    <p className="rounded-2xl bg-sun-100 p-4 text-sm">
      <b className="block text-base">{t.guideTitle(from)}</b>
      {t.guideLead}
    </p>
  );
}

// 무엇이라고 답하면 되는지 보여 준다. 자막을 가리지 않게 자막 아래에 둔다.
export function PracticeLines() {
  const t = useLang().text.practice;
  return (
    <div className="rounded-2xl border-2 border-sun-400 p-4">
      <p className="font-bold">{t.linesTitle}</p>
      <ul className="mt-2 space-y-1.5">
        {t.lines.map((line) => (
          <li key={line.en}>
            <span lang="en" className="font-semibold">
              {line.en}
            </span>{" "}
            <span className="text-sm text-soft">{line.meaning}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
