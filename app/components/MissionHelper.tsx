"use client";

import { useLang } from "../lang/client";
import { checkMission, type MissionHint, type Scenario } from "../lib/missionHints";

// 요청 내용을 보고 적힌 것과 빠진 것을 보여 준다. 빠진 항목을 누르면 입력창에 줄이 생긴다.
export default function MissionHelper({
  scenario,
  text,
  onPick,
}: {
  scenario: Scenario;
  text: string;
  onPick: (hint: MissionHint) => void;
}) {
  const t = useLang().text.helper;
  const done = checkMission(text, scenario);
  const count = scenario.hints.filter((h) => done[h.id]).length;
  const total = scenario.hints.length;

  return (
    <div className="mt-3 rounded-2xl bg-sun-100 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-bold">
          {count === total ? t.all : t.more}
        </p>
        <p className="shrink-0 text-sm font-semibold tabular-nums text-soft" aria-live="polite">
          {t.count(count, total)}
        </p>
      </div>

      <ul className="mt-3 space-y-1.5">
        {scenario.hints.map((hint) =>
          done[hint.id] ? (
            <li key={hint.id} className="flex items-center gap-2.5 px-3 py-1 text-sm text-leaf">
              <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden="true">
                <circle cx="10" cy="10" r="10" fill="currentColor" />
                <path d="M6 10.2l2.7 2.7L14 7.6" stroke="#fff" strokeWidth="2" fill="none" />
              </svg>
              <span className="font-semibold">{hint.label}</span>
              <span className="sr-only">{t.written}</span>
            </li>
          ) : (
            <li key={hint.id}>
              <button
                type="button"
                onClick={() => onPick(hint)}
                className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2 text-left text-sm transition hover:border-coral"
              >
                <svg viewBox="0 0 20 20" className="size-5 shrink-0 text-coral" aria-hidden="true">
                  <circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M10 6v8M6 10h8" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                <span className="min-w-0">
                  <span className="font-semibold">{hint.label}</span>
                  <span className="block text-soft">{t.example(hint.example)}</span>
                </span>
              </button>
            </li>
          )
        )}
      </ul>

      <p className="mt-3 text-sm text-soft">
        {t.onlyWritten}
      </p>
      <p className="mt-1.5 text-sm text-soft">
        {scenario.note ? `${scenario.note} ` : ""}
        {t.neverWrite}
      </p>
    </div>
  );
}
