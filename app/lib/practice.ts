import type { ProfileSnapshot } from "./assistant";

// 체험 통화: 테스터가 자기 휴대폰으로 받아 식당 직원 역할을 한다. 개인정보 없이 예시 손님 이름을 쓴다.
export const PRACTICE_PROFILE: ProfileSnapshot = {
  practice: true,
  full_name: "Minho Kim",
  first_name_spelling: "M-I-N-H-O",
  last_name_spelling: "K-I-M",
  phone_number: "604-555-0123",
};
export const PRACTICE_PLACE = "Maple Kitchen";
export const PRACTICE_SCENARIO = "restaurant_booking";

export const isPractice = (call: { profile_snapshot?: { practice?: boolean } | null } | null | undefined) =>
  call?.profile_snapshot?.practice === true;

// AI가 방금 한 영어를 보고 식당 직원이 할 답을 고른다. 위에서부터 처음 맞는 것을 쓴다.
const REPLIES = [
  ["confirm", /(is that|that's|all) (right|correct)|correct\?|right\?/i],
  ["bye", /\b(good)?bye\b|have a (good|great|nice)|don't need to do anything/i],
  ["parking", /parking/i],
  ["okay", /allerg|peanut/i],
  ["time", /\b(table|available|availability|reservation|what (other )?times?|book|6|six)\b(?!ing)[^.]*\?|(like|want) to (book|make)|check with|hold that/i],
  ["goAhead", /assistant|calling|transcribed/i],
  ["time", /\b(4|four) people\b/i],
  // 그 밖의 말에는 무난하게 답한다.
  ["okay", /./],
] as const;
export type PracticeStep = "greet" | (typeof REPLIES)[number][0];

// 상대가 답한 뒤 AI의 차례일 때는 null을 돌려준다.
export function nextPracticeLine(messages: { speaker: string; transcript_en: string }[]): PracticeStep | null {
  if (!messages.some((m) => m.speaker === "ai")) return messages.length ? null : "greet";
  // AI의 말 한 번이 여러 줄로 나뉘어 올 수 있어 이어서 본다.
  let said = "";
  for (let i = messages.length - 1; i >= 0 && messages[i].speaker === "ai"; i--) {
    said = `${messages[i].transcript_en} ${said}`;
  }
  if (!said) return null;
  return REPLIES.find(([, pattern]) => pattern.test(said))?.[0] ?? "okay";
}
