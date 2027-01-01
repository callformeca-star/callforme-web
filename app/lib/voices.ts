// 고를 수 있는 AI 목소리. 모두 Vapi 신버전(V2)을 지원한다.
// 목소리를 더하려면 여기와 각 언어의 voice.names에 함께 적는다.
export const VOICES = ["Kai", "Sagar", "Emma", "Layla"] as const;
export type Voice = (typeof VOICES)[number];
export const DEFAULT_VOICE: Voice = "Kai";

// 목록에 없는 값이 Vapi로 넘어가면 통화가 연결되지 않으므로 항상 이 함수를 거친다.
export const toVoice = (value: unknown): Voice => VOICES.find((v) => v === value) ?? DEFAULT_VOICE;
