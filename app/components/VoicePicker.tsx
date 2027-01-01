"use client";

import { useId, useSyncExternalStore } from "react";
import { useLang } from "../lang/client";
import { DEFAULT_VOICE, toVoice, VOICES, type Voice } from "../lib/voices";

const VOICE_STORAGE = "callforme_voice";
const listeners = new Set<() => void>();
let current: Voice | null = null;

function saved(): Voice {
  try {
    return toVoice(window.localStorage.getItem(VOICE_STORAGE));
  } catch {
    return DEFAULT_VOICE;
  }
}

export const readVoice = () => (current ??= saved());
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

function chooseVoice(voice: Voice) {
  current = voice;
  try {
    window.localStorage.setItem(VOICE_STORAGE, voice);
  } catch {
    // 저장이 막혀 있으면 이번 접속 동안만 유지된다.
  }
  listeners.forEach((notify) => notify());
}

// 체험과 실제 통화가 같은 선택을 함께 쓴다.
export default function VoicePicker({ note }: { note?: string }) {
  const t = useLang().text.voice;
  const name = useId();
  const voice = useSyncExternalStore(subscribe, readVoice, () => DEFAULT_VOICE);

  return (
    <fieldset>
      <legend className="field-label">{t.title}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {VOICES.map((v) => (
          <label
            key={v}
            className={
              "cursor-pointer rounded-xl border-2 px-2 py-2 text-center transition " +
              "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-coral " +
              (v === voice ? "border-coral bg-coral-soft text-coral-deep" : "border-line hover:border-sun-400")
            }
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={v === voice}
              onChange={() => chooseVoice(v)}
              className="sr-only"
            />
            <b className="block">{v}</b>
            <span className="text-sm">{t.names[v]}</span>
          </label>
        ))}
      </div>
      {note && <p className="mt-2 text-sm text-soft">{note}</p>}
    </fieldset>
  );
}
