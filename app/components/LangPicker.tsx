"use client";

import { useEffect } from "react";
import { getLang, LANGS } from "../lang";
import { chooseLang, useLang } from "../lang/client";

// 언어가 하나뿐이면 보이지 않는다.
export default function LangPicker() {
  const lang = useLang();

  useEffect(() => {
    document.documentElement.lang = lang.code;
  }, [lang]);

  if (LANGS.length < 2) return null;

  return (
    <select
      aria-label={lang.text.hero.language}
      value={lang.code}
      onChange={(e) => chooseLang(getLang(e.target.value))}
      className="rounded-full bg-white px-3 py-1"
    >
      {LANGS.map((l) => (
        <option key={l.code} value={l.code}>
          {l.name}
        </option>
      ))}
    </select>
  );
}
