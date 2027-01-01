"use client";

import { useState } from "react";
import { useLang } from "../lang/client";
import { nextPracticeLine } from "../lib/practice";
import VoicePicker from "./VoicePicker";

// 내 번호로 체험해 보기. onStart는 실패하면 보여 줄 문장을, 성공하면 빈 문자열을 돌려준다.
export default function PracticeCard({
  busy,
  onStart,
}: {
  busy: boolean;
  onStart: (phone: string) => Promise<string>;
}) {
  const { practice: t, voice } = useLang().text;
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
          <VoicePicker note={voice.sampleNote} />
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

// 지금 할 답을 하나만 크게 보여 준다. 자막을 가리지 않게 자막 아래에 둔다.
export function PracticeLine({ messages }: { messages: { speaker: string; transcript_en: string }[] }) {
  const t = useLang().text.practice;
  const step = nextPracticeLine(messages);
  return (
    <div aria-live="polite" className="rounded-2xl border-2 border-sun-400 p-4">
      {step ? (
        <>
          <p className="text-sm font-semibold text-soft">{t.sayNow}</p>
          <p lang="en" className="mt-1 text-2xl font-extrabold">
            {t.lines[step].en}
          </p>
          <p className="text-lg">{t.lines[step].meaning}</p>
          <p className="mt-2 text-sm text-soft">{t.sayFreely}</p>
        </>
      ) : (
        <p className="font-semibold">{t.yourTurnSoon}</p>
      )}
    </div>
  );
}
