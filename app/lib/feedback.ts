import { DEFAULT_LANG } from "../lang";
import type { LangPack, Text } from "../lang/types";

type Outcome = keyof Text["feedback"]["outcomes"];
type Issue = keyof Text["feedback"]["issues"];

export const OUTCOMES: Outcome[] = ["success", "partial", "fail"];
export const ISSUE_CODES: Issue[] = [
  "TIMING_INTERRUPT",
  "INFO_ACCURACY",
  "GUARDRAIL_ESCALATION",
  "STT_TTS_QUALITY",
  "SCENARIO_FLOW",
];

// 운영자 화면은 늘 한국어로 보인다.
export const outcomeLabel = (v: string, lang: LangPack = DEFAULT_LANG) =>
  lang.text.feedback.outcomes[v as Outcome] ?? v;
export const issueLabel = (v: string, lang: LangPack = DEFAULT_LANG) =>
  lang.text.feedback.issues[v as Issue] ?? v;

export const ADMIN_KEY_STORAGE = "callforme_admin_key";
// 운영자가 /admin에서 저장해 둔 비밀번호. 저장소가 막힌 브라우저에서는 빈 값이다.
export function readAdminKey() {
  try {
    return window.localStorage.getItem(ADMIN_KEY_STORAGE)?.trim() ?? "";
  } catch {
    return "";
  }
}
