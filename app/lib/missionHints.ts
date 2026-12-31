import type { LangPack } from "../lang/types";

// 요청 내용에 무엇을 적으면 좋은지 상황별로 알려 주는 안내.
// AI는 적힌 사실만 말하므로, 빠진 내용이 통화 전에 보이게 하는 것이 목적이다.

export interface MissionHint {
  id: string;
  // 입력창에 "라벨: " 형태로 들어가는 이름
  label: string;
  // 무엇을 어느 정도로 적으면 되는지 보여 주는 예
  example: string;
  // 라벨 없이 자유롭게 적은 글에서도 이미 적었는지 알아보는 규칙
  found: (text: string) => boolean;
}

// 화면에 이 순서로 보인다. 문구와 규칙은 언어마다 app/lang 안에 있다.
export const SCENARIO_IDS = [
  "medical_booking",
  "restaurant_booking",
  "reschedule_cancel",
  "cra_government",
  "telecom_bank_insurance",
  "auto_home_service",
  "general_inquiry",
] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];

export interface Scenario {
  id: ScenarioId;
  label: string;
  placeholder: string;
  hints: MissionHint[];
  // 이 상황에서만 필요한 주의
  note?: string;
}

export const listScenarios = (lang: LangPack): Scenario[] =>
  SCENARIO_IDS.map((id) => ({ id, ...lang.scenarios[id] }));

export function getScenario(lang: LangPack, id: string | null | undefined): Scenario {
  const known = SCENARIO_IDS.find((s) => s === id) ?? "general_inquiry";
  return { id: known, ...lang.scenarios[known] };
}

const labelOf = (line: string) => line.match(/^\s*([^:]+):\s*(.*)$/);

// "인원: " 처럼 라벨만 넣고 비워 둔 줄은 적은 것으로 치지 않고, AI에게 보내지도 않는다.
export function dropEmptyLines(text: string, scenario: Scenario): string {
  const labels = new Set(scenario.hints.map((h) => h.label));
  return text
    .split("\n")
    .filter((line) => {
      const m = labelOf(line);
      return !(m && labels.has(m[1].trim()) && !m[2].trim());
    })
    .join("\n")
    .trim();
}

export function checkMission(text: string, scenario: Scenario): Record<string, boolean> {
  const lines = dropEmptyLines(text, scenario).split("\n");
  const labels = new Set(scenario.hints.map((h) => h.label));
  const filled = new Set<string>();
  const free: string[] = [];
  for (const line of lines) {
    const m = labelOf(line);
    if (m && labels.has(m[1].trim())) {
      filled.add(m[1].trim());
      // 라벨 글자 자체가 다른 항목으로 잡히지 않게 내용만 남긴다.
      free.push(m[2]);
    } else {
      free.push(line);
    }
  }
  const body = free.join("\n");
  return Object.fromEntries(
    scenario.hints.map((h) => [h.id, filled.has(h.label) || h.found(body)])
  );
}

// 누른 항목을 "라벨: " 줄로 덧붙인다. 이미 빈 줄이 있으면 그 줄로 커서를 옮긴다.
export function addHintLine(text: string, hint: MissionHint): { text: string; caret: number } {
  const lines = text.split("\n");
  const at = lines.findIndex((line) => labelOf(line)?.[1].trim() === hint.label);
  if (at >= 0) {
    return { text, caret: lines.slice(0, at + 1).join("\n").length };
  }
  const base = text.replace(/\s+$/, "");
  const next = `${base}${base ? "\n" : ""}${hint.label}: `;
  return { text: next, caret: next.length };
}
