export const ISSUE_OPTIONS = [
  { code: "TIMING_INTERRUPT", label: "말 끊김·끼어들기" },
  { code: "INFO_ACCURACY", label: "이름·철자·날짜 오류" },
  { code: "GUARDRAIL_ESCALATION", label: "본인 확인·개입 필요" },
  { code: "STT_TTS_QUALITY", label: "음성 인식·억양 지연" },
  { code: "SCENARIO_FLOW", label: "대화 흐름·마무리 아쉬움" },
];

export const OUTCOME_OPTIONS = [
  { value: "success", label: "성공" },
  { value: "partial", label: "부분 성공" },
  { value: "fail", label: "실패" },
];

export const outcomeLabel = (v: string) => OUTCOME_OPTIONS.find((o) => o.value === v)?.label ?? v;
export const issueLabel = (v: string) => ISSUE_OPTIONS.find((o) => o.code === v)?.label ?? v;

export const ADMIN_KEY_STORAGE = "callforme_admin_key";
// 운영자가 /admin에서 저장해 둔 비밀번호. 저장소가 막힌 브라우저에서는 빈 값이다.
export function readAdminKey() {
  try {
    return window.localStorage.getItem(ADMIN_KEY_STORAGE)?.trim() ?? "";
  } catch {
    return "";
  }
}
