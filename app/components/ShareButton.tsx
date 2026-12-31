"use client";

import { useState } from "react";
import { useLang } from "../lang/client";
import { linkFor } from "../lib/source";

// 통화 내용이나 업체 이름은 넣지 않고 소개 글과 링크만 보낸다.
export default function ShareButton() {
  const lang = useLang();
  const t = lang.text.share;
  const [notice, setNotice] = useState("");

  async function share() {
    const url = linkFor(window.location.origin, "friend", lang);
    setNotice("");
    if (navigator.share) {
      try {
        await navigator.share({ title: "CallForMe", text: t.message, url });
        return;
      } catch (err) {
        // 공유 창을 그냥 닫은 경우다.
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${t.message}\n${url}`);
      setNotice(t.copied);
    } catch {
      setNotice(t.manual(url));
    }
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="font-semibold">{t.title}</p>
      <p className="text-sm text-soft">{t.note}</p>
      <button type="button" onClick={share} className="btn-main mt-3 w-full">
        {t.button}
      </button>
      {notice && (
        <p role="status" className="mt-2 text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
