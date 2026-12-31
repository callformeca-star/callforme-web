import type { Scenario, ScenarioId } from "../lib/missionHints";
import type { text } from "./ko/text";

export type Text = typeof text;

// 언어 하나에 필요한 모든 것
export interface LangPack {
  // 주소의 ?lang= 값이자 html lang 값
  code: string;
  // 언어 선택 칸에 보이는 이름
  name: string;
  // AI에게 지시할 때 쓰는 영어 이름
  englishName: string;
  text: Text;
  scenarios: Record<ScenarioId, Omit<Scenario, "id">>;
  // 통화 기록을 요약하게 하는 지시문
  summaryPrompt: (clientName: string) => string;
}
