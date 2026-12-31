"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useLang } from "../lang/client";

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
  const t = useLang().text.install;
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
      <h2 className="text-lg font-bold">{t.title}</h2>
      {installed ? (
        <p className="mt-2">{t.done}</p>
      ) : prompt ? (
        <button type="button" onClick={install} className="btn-quiet mt-3 w-full py-3">
          {t.add}
        </button>
      ) : device === "ios" ? (
        <>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>{t.ios1}</li>
            <li>{t.ios2}</li>
          </ol>
          <p className="mt-2 text-sm text-soft">
            {t.iosNote}
          </p>
        </>
      ) : (
        <p className="mt-2">{t.android}</p>
      )}
    </div>
  );
}
