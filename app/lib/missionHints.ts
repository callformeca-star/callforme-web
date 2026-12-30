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

export interface Scenario {
  id: string;
  label: string;
  placeholder: string;
  hints: MissionHint[];
  // 이 상황에서만 필요한 주의
  note?: string;
}

const DATE =
  /오늘|내일|모레|글피|이번\s*주|다음\s*주|담\s*주|다다음|주말|평일|다음\s*달|[월화수목금토일]요일|\d{1,2}\s*월|\d{1,2}\s*일|\d{1,2}\/\d{1,2}/;
const TIME = /오전|오후|아침|점심|저녁|정오|\d{1,2}\s*시(?!간)|\d{1,2}:\d{2}|\d\s*(am|pm)\b/i;
// 시간이나 요일에 바로 이어지는 범위 표현만 인정한다. "창가 아니어도 관계없음"은 시간 여유가 아니다.
const RANGE = new RegExp(
  [
    "\\d{1,2}(:\\d{2})?\\s*(시|시\\s*반)?\\s*[~–-]\\s*(오전|오후|저녁)?\\s*\\d{1,2}(\\s*시|:\\d{2}|\\s*[ap]m)",
    "[월화수목금토일](요일)?\\s*[~–-]\\s*[월화수목금토일]",
    "(시|시\\s*반|오전|오후|저녁|아침|요일|평일|주말|\\d\\s*일|:\\d{2}|시간|날짜|언제)\\s*(이후|이전|부터|까지|사이|전후|아무\\s*때)",
    "(시|시\\s*반|오전|오후|저녁|아침|요일|평일|주말|\\d\\s*일|:\\d{2}|시간|날짜|언제)(은|는|이|도|면|이면|이라도|든|든지)?\\s*(아무\\s*때나\\s*)?(다\\s*)?(괜찮|상관\\s*없|관계\\s*없|가능(?!한지|할지|하면|여부|한가|할까|해요\\?))",
    "아무\\s*(때|날)",
  ].join("|"),
  "i"
);
const ALLERGY = /알(러지|레르기|레르지|러르기|레지)/;
const QUESTION = /는지|한지|인지|할지|을지|얼마|여부|물어|문의|\?/;
const REFERENCE = /(예약|접수|참조|확인|고객|신청|파일|케이스)\s*번호|reference|confirmation|case\s*#/i;

const has = (re: RegExp) => (text: string) => re.test(text);
const hasPeople = (text: string) =>
  // "알러지 1명"은 일행 수가 아니다.
  /(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*명|\d+\s*인(?!분|치)|혼자/.test(
    text.replace(/알[러레]\S*\s*(있는\s*(사람|분)\s*)?\S{0,2}\s*(\d+|한|두|세|네)\s*명/g, "")
  );

const when: MissionHint = {
  id: "when",
  label: "원하는 날짜·시간",
  example: "다음 주 화요일 오전 10시",
  found: (t) => DATE.test(t) && TIME.test(t),
};
const range = (example: string): MissionHint => ({
  id: "range",
  label: "가능한 범위",
  example,
  found: has(RANGE),
});
const ask = (example: string): MissionHint => ({
  id: "ask",
  label: "물어볼 것",
  example,
  found: has(QUESTION),
});

export const SCENARIOS: Scenario[] = [
  {
    id: "medical_booking",
    label: "병원·검진",
    placeholder:
      "예: 다음 주 화요일 오전 10시 정기 검진 예약. 화~목 오전이면 다 괜찮음. Dr. Kim 희망, 안 되면 다른 의사도 좋음. 작년에 간 적 있음. 준비물이 있는지 물어봐 줘.",
    hints: [
      {
        id: "reason",
        label: "방문 이유",
        example: "정기 검진, 또는 2주째 기침",
        found: has(
          /검진|증상|아파|아프|통증|기침|열이|두통|치통|스케일링|검사|접종|백신|처방|상담|리필|발치|충치|진료|치료/
        ),
      },
      when,
      range("화~목 오전이면 다 괜찮음"),
      {
        id: "doctor",
        label: "원하는 의사",
        example: "Dr. Kim, 안 되면 다른 의사도 좋음",
        found: has(/\bdr\b|닥터|의사|선생님|전문의|원장/i),
      },
      {
        id: "visited",
        label: "방문한 적",
        example: "처음, 또는 작년에 방문",
        found: has(/처음|초진|첫\s*방문|기존|재진|다니던|다니는|신규|간\s*적|방문한\s*적/),
      },
      ask("준비물, 비용이 있는지"),
    ],
  },
  {
    id: "restaurant_booking",
    label: "식당 예약",
    placeholder:
      "예: 다음 주 금요일 저녁 6시 4명 예약(아이 1명 포함). 5시 반~7시 사이면 괜찮음. 1명이 땅콩 알러지 심함. 창가 자리 희망, 없으면 아무 자리나. 주차 가능한지 물어봐 줘.",
    hints: [
      when,
      { id: "people", label: "인원", example: "4명, 아이 1명 포함", found: hasPeople },
      range("5시 반~7시 사이면 괜찮음"),
      {
        id: "allergy",
        label: "알러지·못 먹는 음식",
        example: "1명이 땅콩 알러지 (없으면 '없음')",
        found: (t) => ALLERGY.test(t) || /채식|비건|할랄|못\s*먹/.test(t),
      },
      {
        id: "seat",
        label: "자리·요청",
        example: "창가 희망, 없으면 아무 자리나",
        found: has(/창가|자리|테이블|룸|방으로|아기\s*의자|유아|부스|야외|패티오|생일|케이크/),
      },
      ask("주차가 되는지, 예약금이 있는지"),
    ],
  },
  {
    id: "reschedule_cancel",
    label: "변경·취소",
    placeholder:
      "예: 1월 8일 오전 10시 Dr. Miller 예약을 그 다음 주로 변경. 월~수 오전이면 다 괜찮음. 출장 때문. 예약번호는 없음. 변경 수수료가 있는지 물어봐 줘.",
    hints: [
      {
        id: "current",
        label: "지금 예약",
        example: "1월 8일 오전 10시, Dr. Miller",
        found: (t) => DATE.test(t) && TIME.test(t),
      },
      {
        id: "action",
        label: "변경인지 취소인지",
        example: "변경, 맞는 시간이 없으면 취소",
        found: has(/변경|취소|바꾸|바꿔|옮기|옮겨|미루|미뤄|당기|당겨|연기/),
      },
      range("그 다음 주 월~수 오전"),
      {
        id: "why",
        label: "이유",
        example: "출장 때문에",
        found: has(/때문|이유|사정|출장|여행|아파서|일이\s*생/),
      },
      {
        id: "reference",
        label: "예약번호",
        example: "A1234 (없으면 '없음')",
        found: has(REFERENCE),
      },
      ask("수수료가 있는지"),
    ],
  },
  {
    id: "cra_government",
    label: "CRA·정부기관",
    placeholder:
      "예: 2025년 세금 신고 관련. 12월에 추가 서류를 내라는 편지를 받음. 편지의 참조번호 12345. 온라인으로 이미 제출했는데 반영이 안 됨. 접수됐는지, 언제 처리되는지 물어봐 줘.",
    note: "본인 확인을 요구하는 곳이라, 통화 중에 직접 참여하셔야 할 수 있어요.",
    hints: [
      {
        id: "topic",
        label: "용건",
        example: "추가 서류를 내라는 편지를 받음",
        found: has(/편지|서류|신고|환급|베네핏|혜택|보조금|계정|주소\s*변경|신청|납부|연금|면허/),
      },
      {
        id: "period",
        label: "해당 연도·날짜",
        example: "2025년 신고분, 12월에 받은 편지",
        found: has(/20\d{2}\s*년?|작년|올해|재작년|\d{1,2}\s*월/),
      },
      {
        id: "reference",
        label: "편지의 참조번호",
        example: "12345 (없으면 '없음')",
        found: has(REFERENCE),
      },
      {
        id: "tried",
        label: "이미 해본 것",
        example: "온라인으로 제출했는데 반영 안 됨",
        found: has(/이미|해\s*봤|해봤|제출했|냈는데|보냈|전화했|신청했/),
      },
      ask("접수됐는지, 언제 처리되는지"),
    ],
  },
  {
    id: "telecom_bank_insurance",
    label: "통신·은행·보험",
    placeholder:
      "예: 인터넷 요금이 이번 달에 $75에서 $95로 오름. 이유를 물어보고 원래 요금으로 내려 달라고 요청. 1년 약정까지는 괜찮음. 고객번호 12345.",
    note: "본인 확인을 요구하는 곳이 많아, 통화 중에 직접 참여하셔야 할 수 있어요.",
    hints: [
      {
        id: "topic",
        label: "무슨 일인지",
        example: "요금이 $75에서 $95로 오름",
        found: has(/요금|청구|해지|가입|갱신|보장|클레임|고장|안\s*돼|안\s*됨|끊|인상|오름|올랐|명세서|수수료/),
      },
      {
        id: "goal",
        label: "원하는 결과",
        example: "원래 요금으로 내리기",
        found: has(/원하|내려|낮춰|환불|요청|해\s*달라|해지|바꿔|변경|취소|면제/),
      },
      {
        id: "limit",
        label: "받아들일 조건",
        example: "월 $80 이하, 1년 약정까지",
        found: has(/이하|이상|까지|약정|넘으면|안\s*넘|최대|최소|조건/),
      },
      {
        id: "reference",
        label: "고객번호",
        example: "12345 (없으면 '없음')",
        found: has(REFERENCE),
      },
      ask("왜 올랐는지, 위약금이 있는지"),
    ],
  },
  {
    id: "auto_home_service",
    label: "자동차·수리",
    placeholder:
      "예: 2019 Honda Civic 브레이크에서 소리가 남. 다음 주 월요일 오전 9시 점검 예약. 월~수 아무 때나 괜찮음. 견적이 $300 넘으면 먼저 알려 줘. 얼마나 걸리는지 물어봐 줘.",
    hints: [
      {
        id: "item",
        label: "무엇을",
        example: "2019 Honda Civic, 또는 세탁기 LG",
        found: has(
          /차량|자동차|타이어|엔진|세탁기|건조기|냉장고|식기\s*세척기|보일러|히터|에어컨|싱크|변기|수도|배관|전기|지붕|창문|문이|honda|toyota|hyundai|kia|tesla|ford|bmw|benz|mazda|nissan|lexus|subaru/i
        ),
      },
      {
        id: "problem",
        label: "증상·필요한 일",
        example: "브레이크에서 소리가 남",
        found: has(/소리|고장|안\s*돼|안\s*됨|안\s*켜|새|막|점검|교체|수리|교환|청소|설치|견적|경고등/),
      },
      when,
      range("월~수 아무 때나 괜찮음"),
      {
        id: "budget",
        label: "예산",
        example: "$300 넘으면 먼저 알려 줘",
        found: has(/\$\s*\d|\d\s*(불|달러)|예산/),
      },
      ask("얼마나 걸리는지, 출장비가 있는지"),
    ],
  },
  {
    id: "general_inquiry",
    label: "그 밖의 문의",
    placeholder:
      "예: 지난주에 산 의자를 반품하고 싶음. 영수증 있고 포장은 뜯음. 환불이 안 되면 교환도 괜찮음. 매장에 가져가야 하는지, 언제까지 되는지 물어봐 줘.",
    hints: [
      {
        id: "topic",
        label: "용건",
        example: "지난주에 산 의자를 반품",
        found: has(/싶|원함|원해|반품|교환|환불|확인|예약|신청|문의/),
      },
      {
        id: "background",
        label: "알려줄 상황",
        example: "영수증 있고 포장은 뜯음",
        found: has(/있고|있음|없음|했음|했는데|받음|상태|지난|이미/),
      },
      {
        id: "fallback",
        label: "안 될 때는",
        example: "환불이 안 되면 교환도 괜찮음",
        found: has(/안\s*되면|없으면|아니면|대신|상관\s*없|관계\s*없/),
      },
      ask("언제까지 되는지, 비용이 있는지"),
    ],
  },
];

export const getScenario = (id: string | null | undefined): Scenario =>
  SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[SCENARIOS.length - 1];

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
