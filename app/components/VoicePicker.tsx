"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import { useLang } from "../lang/client";
import { DEFAULT_VOICE, toVoice, VOICE_SAMPLES, VOICES, type Voice } from "../lib/voices";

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

// 들어보기는 한 번에 하나만 재생한다.
type Sample = { voice: Voice; state: "loading" | "playing" | "failed" } | null;
let sample: Sample = null;
let audio: HTMLAudioElement | null = null;

function setSample(next: Sample) {
  sample = next;
  listeners.forEach((notify) => notify());
}

export function stopSample() {
  audio?.pause();
  audio = null;
  if (sample) setSample(null);
}

function playSample(voice: Voice) {
  stopSample();
  const el = new Audio(VOICE_SAMPLES[voice]);
  audio = el;
  // 그사이 다른 목소리를 눌렀으면 늦게 온 소식은 무시한다.
  const report = (next: Sample) => {
    if (audio === el) setSample(next);
  };
  el.onplaying = () => report({ voice, state: "playing" });
  el.onended = () => report(null);
  el.onerror = () => report({ voice, state: "failed" });
  setSample({ voice, state: "loading" });
  el.play().catch(() => report({ voice, state: "failed" }));
}

// 체험과 실제 통화가 같은 선택을 함께 쓴다.
export default function VoicePicker({ note }: { note?: string }) {
  const t = useLang().text.voice;
  const name = useId();
  const voice = useSyncExternalStore(subscribe, readVoice, () => DEFAULT_VOICE);
  const heard = useSyncExternalStore(subscribe, () => sample, () => null);

  useEffect(() => stopSample, []);

  return (
    <fieldset>
      <legend className="field-label">{t.title}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {VOICES.map((v) => {
          const on = heard?.voice === v && heard.state !== "failed";
          const action = !on ? t.listen : heard.state === "loading" ? t.loading : t.stop;
          return (
            <div
              key={v}
              className={
                "flex flex-col rounded-xl border-2 text-center transition " +
                "has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-coral " +
                (v === voice ? "border-coral bg-coral-soft text-coral-deep" : "border-line hover:border-sun-400")
              }
            >
              <label className="flex-1 cursor-pointer px-1 pt-2">
                <input
                  type="radio"
                  name={name}
                  value={v}
                  checked={v === voice}
                  onChange={() => chooseVoice(v)}
                  className="sr-only"
                />
                <b className="block">{v}</b>
                <span className="block text-sm">{t.names[v]}</span>
              </label>
              <button
                type="button"
                aria-label={t.listenTo(v, action)}
                onClick={() => (on ? stopSample() : playSample(v))}
                className="min-h-11 w-full rounded-xl px-1 text-sm font-semibold underline underline-offset-4"
              >
                {action}
              </button>
            </div>
          );
        })}
      </div>
      {heard?.state === "failed" && (
        <p role="status" className="mt-2 text-sm text-berry-deep">
          {t.failed}
        </p>
      )}
      {note && <p className="mt-2 text-sm text-soft">{note}</p>}
    </fieldset>
  );
}
