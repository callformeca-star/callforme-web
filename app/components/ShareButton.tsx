"use client";

import { useState } from "react";
import { linkFor } from "../lib/source";

const TEXT =
  "영어 전화 하기 싫어서 AI한테 시켜봤어ㅎㅎ 한국어로 적으면 대신 전화해 주고 자막도 한국어로 나와. 무료고 설치 없이 바로 돼.";

// 통화 내용이나 업체 이름은 넣지 않고 소개 글과 링크만 보낸다.
export default function ShareButton() {
  const [notice, setNotice] = useState("");

  async function share() {
    const url = linkFor(window.location.origin, "friend");
    setNotice("");
    if (navigator.share) {
      try {
        await navigator.share({ title: "CallForMe", text: TEXT, url });
        return;
      } catch (err) {
        // 공유 창을 그냥 닫은 경우다.
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${TEXT}\n${url}`);
      setNotice("복사했어요. 카톡에 붙여넣어 보내 주세요.");
    } catch {
      setNotice(`이 주소를 보내 주세요: ${url}`);
    }
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="font-semibold">영어 전화 미루고 있는 친구가 있다면</p>
      <p className="text-sm text-soft">소개 글과 링크만 보내요. 통화 내용은 들어가지 않아요.</p>
      <button type="button" onClick={share} className="btn-main mt-3 w-full">
        카톡으로 친구에게 보내기
      </button>
      {notice && (
        <p role="status" className="mt-2 text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
