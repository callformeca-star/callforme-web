import { parseCanadianPhone } from "./phone";

// 지역번호로 받는 곳의 시간대를 짐작한다. 여기 없는 번호는 온타리오·퀘벡(동부 시간)이다.
const ZONES: [string, string][] = [
  ["America/Vancouver", "236 250 257 604 672 778"],
  ["America/Edmonton", "368 403 587 780 825"],
  ["America/Regina", "306 474 639"],
  ["America/Winnipeg", "204 431 584"],
  ["America/Halifax", "428 506 782 902"],
  ["America/St_Johns", "709 879"],
  ["America/Yellowknife", "867"],
];
const TOLL_FREE = /^\+1(800|833|844|855|866|877|888)/;

// 전화하기에 너무 늦거나 이른 시간(밤 9시~아침 8시)이면 받는 곳의 지금 시각을, 아니면 빈 문자열을 돌려준다.
export function awkwardHour(rawPhone: string, locale: string, now: Date = new Date()) {
  const parsed = parseCanadianPhone(rawPhone);
  // 1-800 같은 대표번호는 시간대를 알 수 없고 밤에도 받는 곳이 많다.
  if (!parsed.ok || TOLL_FREE.test(parsed.phone)) return "";
  const area = parsed.phone.slice(2, 5);
  const timeZone = ZONES.find(([, codes]) => codes.includes(area))?.[0] ?? "America/Toronto";
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour >= 8 && hour < 21) return "";
  return new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" }).format(now);
}
