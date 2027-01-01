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
