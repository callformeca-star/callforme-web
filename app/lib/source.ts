import { DEFAULT_LANG } from "../lang";
import type { LangPack } from "../lang/types";

// 테스터가 어느 링크로 들어왔는지 구분한다. 공유할 때 주소 뒤에 ?from=이름 을 붙인다.
export const CHANNELS: Record<string, string> = {
  people: "지인 부탁",
  kakao: "카카오톡",
  facebook: "페이스북",
  instagram: "인스타그램",
  youtube: "유튜브",
  daum: "다음 카페",
  naver: "네이버 카페",
  vanchosun: "밴조선",
  joongang: "중앙일보",
  flyer: "전단지 QR",
  friend: "친구에게 보내기 버튼",
  app: "홈 화면 앱",
  direct: "주소 직접 입력·알 수 없음",
};

// 영문 소문자, 숫자, 점, 하이픈만 남긴다.
export const cleanSource = (v: string) =>
  v.toLowerCase().replace(/[^a-z0-9.-]+/g, "-").replace(/^[-.]+/, "").slice(0, 40).replace(/[-.]+$/, "");

// "kakao-rent"는 "카카오톡 (rent)"처럼 보여 준다.
export function sourceLabel(source: string) {
  if (Object.hasOwn(CHANNELS, source)) return CHANNELS[source];
  const [head, ...rest] = source.split("-");
  return rest.length && Object.hasOwn(CHANNELS, head) ? `${CHANNELS[head]} (${rest.join("-")})` : source;
}

// 한국어가 아닌 화면에서 만든 링크는 받는 사람에게도 같은 언어로 열린다.
export function linkFor(origin: string, source: string, lang: LangPack = DEFAULT_LANG) {
  const query = new URLSearchParams();
  if (source !== "direct" && source !== "app") query.set("from", source);
  if (lang !== DEFAULT_LANG) query.set("lang", lang.code);
  const text = query.toString();
  return text ? `${origin}/?${text}` : origin;
}

const SOURCE_STORAGE = "callforme_source";
const SENT_STORAGE = "callforme_visit_sent";

function detectSource() {
  const tagged = cleanSource(new URLSearchParams(window.location.search).get("from") ?? "");
  if (tagged) return tagged;
  // 꼬리표를 빼먹고 올린 링크는 열린 앱이나 직전 사이트로 짐작한다.
  const ua = navigator.userAgent;
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "facebook";
  try {
    const host = new URL(document.referrer).hostname.replace(/^(www|m|l|lm)\./, "");
    if (host && host !== window.location.hostname) return cleanSource(host) || "direct";
  } catch {
    // 직전 사이트 정보가 없다.
  }
  return "direct";
}

// 처음 들어온 경로를 기억해 두고 계속 그 경로로 센다.
export function readSource() {
  try {
    const saved = window.localStorage.getItem(SOURCE_STORAGE);
    if (saved) return saved;
    const found = detectSource();
    window.localStorage.setItem(SOURCE_STORAGE, found);
    return found;
  } catch {
    return detectSource();
  }
}

// 브라우저마다 한 번만 기록한다. 실패해도 화면에는 영향이 없고 다음 방문 때 다시 보낸다.
export async function recordVisit(testerKey: string) {
  try {
    if (window.localStorage.getItem(SENT_STORAGE)) return;
    const res = await fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ testerKey, source: readSource() }),
    });
    if (res.ok) window.localStorage.setItem(SENT_STORAGE, "1");
  } catch {
    // 방문 기록은 통화 기능과 무관하므로 조용히 넘어간다.
  }
}
