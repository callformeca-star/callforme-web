"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_LANG, findLang, LANGS } from "./index";
import type { LangPack } from "./types";

const LANG_STORAGE = "callforme_lang";
const listeners = new Set<() => void>();
let current: LangPack | null = null;

const save = (code: string) => {
  try {
    window.localStorage.setItem(LANG_STORAGE, code);
  } catch {
    // 저장이 막혀 있으면 이번 접속 동안만 유지된다.
  }
};

// 링크의 ?lang= 이 먼저, 다음은 지난번에 고른 언어, 그다음은 브라우저 언어다.
function detect(): LangPack {
  const linked = findLang(new URLSearchParams(window.location.search).get("lang"));
  if (linked) {
    save(linked.code);
    return linked;
  }
  try {
    const saved = findLang(window.localStorage.getItem(LANG_STORAGE));
    if (saved) return saved;
  } catch {
    // 저장소를 읽을 수 없으면 브라우저 언어로 정한다.
  }
  for (const wanted of navigator.languages ?? []) {
    const hit = findLang(wanted) ?? LANGS.find((l) => l.code.split("-")[0] === wanted.split("-")[0]);
    if (hit) return hit;
  }
  return DEFAULT_LANG;
}

const read = () => (current ??= detect());
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

export const useLang = () => useSyncExternalStore(subscribe, read, () => DEFAULT_LANG);

export function chooseLang(lang: LangPack) {
  current = lang;
  save(lang.code);
  listeners.forEach((notify) => notify());
}
