"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Device = "ios" | "android" | null;

// 이미 홈 화면에서 열었거나 컴퓨터이면 안내하지 않는다.
function detectDevice(): Device {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return null;
  const ua = navigator.userAgent;
  // 아이패드는 자신을 맥으로 소개하므로 터치 여부를 함께 본다.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : null;
}
const noSubscribe = () => () => {};

export default function InstallCard() {
  const device = useSyncExternalStore<Device>(noSubscribe, detectDevice, () => null);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    // 컴퓨터에서는 브라우저가 원래 보여 주는 설치 안내를 그대로 둔다.
    if (!detectDevice()) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    // 한 번 띄운 설치 창은 다시 쓸 수 없다.
    setPrompt(null);
    if (outcome === "accepted") setInstalled(true);
  }

  if (!device) return null;

  return (
    <div className="card">
      <h2 className="text-lg font-bold">홈 화면에 두고 앱처럼 쓰기</h2>
      {installed ? (
        <p className="mt-2">홈 화면에 추가했어요. 다음부터는 아이콘을 눌러 여세요.</p>
      ) : prompt ? (
        <button type="button" onClick={install} className="btn-quiet mt-3 w-full py-3">
          홈 화면에 추가
        </button>
      ) : device === "ios" ? (
        <>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>브라우저의 공유 버튼(네모에서 화살표가 나온 모양)을 누르세요.</li>
            <li>&lsquo;홈 화면에 추가&rsquo;를 고르세요.</li>
          </ol>
          <p className="mt-2 text-sm text-soft">
            공유 버튼이 안 보이면 점 세 개(⋯) 메뉴 안에 있어요. 홈 화면에서 처음 열면 프로필을 다시 적어야 할 수
            있어요.
          </p>
        </>
      ) : (
        <p className="mt-2">브라우저 메뉴(⋮)에서 &lsquo;홈 화면에 추가&rsquo;를 고르세요.</p>
      )}
    </div>
  );
}
