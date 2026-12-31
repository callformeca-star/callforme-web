import type { LangPack } from "../types";
import { scenarios } from "./scenarios";
import { text } from "./text";

export const ko: LangPack = {
  code: "ko",
  name: "한국어",
  englishName: "Korean",
  text,
  scenarios,
  summaryPrompt: (clientName) =>
    `다음 영문 전화 통화 기록을 바탕으로 한국어로 핵심 결과를 3~4줄로 간결하게 요약하세요. 확정된 날짜/시간, 비용/수수료, 접수번호(Reference Number), 그리고 ${clientName} 님이 추가로 확인해야 할 사항이 있다면 명확히 적으세요. 통화 중 요일·날짜·시간이 서로 다르게 언급되었거나 상대방이 최종 확인하지 않은 내용은 확정으로 쓰지 말고 맨 앞에 "확인 필요:"로 적으세요.`,
};
