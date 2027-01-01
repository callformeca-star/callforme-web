// 고를 수 있는 AI 목소리. 모두 Vapi 신버전(V2)을 지원한다.
// 목소리를 더하려면 여기와 각 언어의 voice.names에 함께 적는다.
export const VOICES = ["Kai", "Nico", "Emma", "Layla"] as const;
export type Voice = (typeof VOICES)[number];
export const DEFAULT_VOICE: Voice = "Kai";

// 목록에 없는 값이 Vapi로 넘어가면 통화가 연결되지 않으므로 항상 이 함수를 거친다.
export const toVoice = (value: unknown): Voice => VOICES.find((v) => v === value) ?? DEFAULT_VOICE;

// 들어보기 음원. Vapi 공식 문서에 있는 예시를 그대로 재생한다. 주소가 바뀌면 화면에 안내만 나오고 통화에는 영향이 없다.
const SAMPLE_BASE = "https://docs.vapi.ai/_fern-files/vapi.docs.buildwithfern.com";
export const VOICE_SAMPLES: Record<Voice, string> = {
  Kai: `${SAMPLE_BASE}/e62bcc299bdd414e2257a7cda62663091c53f90c641da4288fc2dcd2771c2f08/static/audio/kai-sample.wav`,
  Nico: `${SAMPLE_BASE}/bf1f929013379c371e550702265de63dabe2a16b01be4f89134eccd4c5fe5b34/static/audio/nico-sample.wav`,
  Emma: `${SAMPLE_BASE}/ee8e5dcf268c4fd3b6f86f5f8503ae11e916367557b3d4593b7f487ec45e6334/static/audio/emma-sample.wav`,
  Layla: `${SAMPLE_BASE}/e3e3addbe31e154ff798dc7cc76da2aef89c0259205bd39e3f381328326fa65e/static/audio/layla-sample.wav`,
};
