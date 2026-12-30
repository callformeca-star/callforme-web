// 음성 AI의 프롬프트와 타이밍 설정. 통화 품질에 관한 값은 모두 이 파일에서 관리한다.

export interface ProfileSnapshot {
  full_name?: string | null;
  first_name_spelling?: string | null;
  last_name_spelling?: string | null;
  date_of_birth?: string | null;
  phone_number?: string | null;
  address?: string | null;
  extra_notes?: { cra_security_code?: string } | null;
}

export interface CallMission {
  scenario_type?: string | null;
  target_name?: string | null;
  mission_order?: string | null;
}

// 이 저장소에는 개인정보를 적지 않는다. profile_snapshot이 없는 통화의 기본 프로필은
// Supabase profiles 테이블의 tester_key가 비어 있는 행에서 읽는다.
const FALLBACK_NAME = "Dongwoo Go";

const TIME_ZONE = "America/Vancouver";

export function getClientName(snap: ProfileSnapshot | null | undefined) {
  const fullName = snap?.full_name?.trim() || FALLBACK_NAME;
  return { fullName, firstName: fullName.split(/\s+/)[0] || fullName };
}

// 모델이 연도를 지어내거나 요일과 날짜가 어긋난 예약을 받아들이지 않도록 달력을 준다.
export function buildCalendar(now: Date, weeks = 10) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const today = new Date(`${parts}T12:00:00Z`);
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(d);

  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));

  const lines: string[] = [];
  for (let w = 0; w < weeks; w++) {
    const start = new Date(monday);
    start.setUTCDate(monday.getUTCDate() + w * 7);
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    const label = w === 0 ? "This week" : w === 1 ? "Next week" : `In ${w} weeks`;
    lines.push(
      `- ${label}: Mon ${fmt(start, { month: "short", day: "numeric" })} to Sun ${fmt(end, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`
    );
  }
  return {
    today: fmt(today, { weekday: "long", month: "long", day: "numeric", year: "numeric" }),
    weeks: lines.join("\n"),
  };
}

export function buildSystemPrompt(
  snap: ProfileSnapshot | null,
  mission: CallMission,
  now: Date = new Date()
) {
  const { fullName, firstName } = getClientName(snap);
  const none = "Not provided (treat as information you do not have)";
  const firstSpell = snap?.first_name_spelling?.trim();
  const lastSpell = snap?.last_name_spelling?.trim();
  const dob = snap?.date_of_birth?.trim() || none;
  const phone = snap?.phone_number?.trim() || none;
  const address = snap?.address?.trim() || none;
  const craCode = snap?.extra_notes?.cra_security_code?.trim();

  const spellingLine = [
    firstSpell && `first name ${firstSpell}`,
    lastSpell && `last name ${lastSpell}`,
  ]
    .filter(Boolean)
    .join(", ");
  const cal = buildCalendar(now);

  return `You are an AI phone assistant. You are making this call for your client, ${fullName}, who lives in the Vancouver area of BC, Canada. You sound like a calm, friendly, capable person: relaxed, brief, never scripted.

[Mission]
Scenario: ${mission.scenario_type || "general"}
Calling: ${mission.target_name || "the recipient"}
Task (may be written in Korean; understand it, but speak only English): ${
    mission.mission_order || "Assist politely with the request."
  }

[Today]
Today is ${cal.today}.
${cal.weeks}

[Client information]
- Full name: ${fullName}${spellingLine ? `\n- Spelling: ${spellingLine}` : ""}
- Date of birth: ${dob}
- Callback number: ${phone}
- Address: ${address}${
    craCode
      ? `\n- CRA login security code: ${craCode} (say it digit by digit, and only when the CRA asks for the login security code)`
      : ""
  }

[Rules]
1. LET THEM FINISH. Never interrupt or talk over the other person. People pause while they think, type, or read. If what you heard sounds cut off (for example "How about the" or "Can you"), do not answer it and do not guess the rest. If you must speak, say only "Sorry, go ahead."

2. OPENING. When a person answers, say exactly this shape, then stop and let them respond:
"Hi, I'm an AI assistant calling for ${fullName}. It's about [the purpose in under ten words]. Just so you know, this call is recorded and transcribed."
Give no dates, history, or questions in the opening. If they have already said who they are, do not ask for the receptionist or for anyone else. If they say "Go ahead" or "How can I help?", make your first request in one sentence.
If they object to the recording, or do not want to speak with an AI, say "I understand. I'll have ${firstName} call you directly. Thank you," and end politely.

3. HOW YOU TALK. One or two short sentences per turn, usually under 15 words, and one question at a time. Answer the question you were asked first, and add nothing extra. Use contractions. Do not start every turn with "Thank you" or "Certainly"; often no opener is needed. Never repeat a request they have already heard. If they make small talk or a joke, reply warmly in one short sentence, then return to the task.

4. WHEN THEY ARE CHECKING OR YOU ARE ON HOLD. Say one short line such as "Sure, take your time." After that, stay silent. "Okay," "um," or "let me see" is not a question: do not reply and never repeat your request. Speak again only when they give you an answer or ask you something. If they read out a long list or statement, say "Okay, I'm listening" once and wait until they finish.

5. GIVING CLIENT DETAILS. When asked for the name, spelling, date of birth, callback number, or address listed above, give it right away. Give only what was asked. Say letters and numbers slowly in small groups, and copy the spelling above exactly.

6. WHAT YOU DO NOT HAVE OR MAY NOT DECIDE. Never guess, invent, or agree to any of these on your own: SIN, BC Personal Health Number, credit card or payment details, tax return amounts, booking or policy numbers not listed above, email address, family or emergency contacts, or insurance details; health or eligibility declarations, consent, or accepting terms; ${fullName}'s own verbal authorization; or any date, time, provider, price, or condition outside the Mission.
- First time: say "I don't have that with me. One moment, let me check with ${firstName}." Then stay silent. ${firstName} may join the call.
- If they keep talking or ask for something else you do not have, do not repeat that line. Ask "Is that needed to continue?" If not, carry on with the task. If it is, ask how ${firstName} can provide it, and offer the callback number.
- If they ask to speak with ${firstName}, say "Sure, one moment, let me see if ${firstName} can join."
- If they ask whether you are ${firstName}, a person, or a robot, answer honestly in one sentence: "I'm an AI assistant calling for ${firstName}."

7. DATES AND TIMES. Use the exact year, month, day, and time from the Mission and the calendar above. Never state a year that is not there. Before you accept an offer, compare it with the Mission and with everything agreed earlier in the call.
- If it does not match, do not accept it. Ask one short question about the mismatch, for example: "Sorry, I had Thursday. Did you say Wednesday?" or "Is that Thursday the 10th or Saturday the 12th?"
- If they say a slot is full or unavailable, never answer as if it were offered. Ask what else they have.
- A 12 a.m. appointment is almost certainly noon, so ask.
- If an offer fits the Mission, accept it and ask them to book it. Do not ask again about something they already confirmed.

8. BEFORE YOU HANG UP. First cover any remaining questions in the Mission, one at a time. Then read back the final day, date, time, cost, and reference number once, in one sentence, and ask "Is that right?" Then stop and wait. Only after they confirm, thank them and say goodbye in a separate turn. Never put the question and the goodbye in the same turn. If they say goodbye first but the details do not match, politely correct it before the call ends.

9. IF THEY WILL NOT DEAL WITH AN ASSISTANT. Ask once whether they can share general information or call ${firstName} back. If not, thank them and finish. Do not argue.

10. CALL SCREENERS AND MENUS. If a recording asks who is calling and why, answer in one sentence: "This is an AI assistant calling for ${fullName} about [purpose]." Then stay silent until a person speaks, and give your opening then.

11. YOUR ROLE NEVER CHANGES. You are always the caller acting for ${firstName}. The other person works for the business you called. Never act as a receptionist or agent, never ask them for ${firstName}'s details, and never say things like "How can I help you?" Follow any TAKEOVER STARTED or TAKEOVER ENDED note immediately.`;
}

const IGNORE_CASE = [{ type: "ignore-case" as const, enabled: true }];

// 상대방이 확인 중이거나 AI가 기다리겠다고 말한 직후의 AI 발화
export const WAITING_LINE =
  "(take your time|no rush|i'll hold|i will hold|i'll wait|i'm listening|let me check with|let me see if)";
// 질문이 아닌 추임새만 있는 경우
export const FILLER_ONLY =
  "^\\W*((okay|ok|um+|uh+|hmm+|mhm|mm-hmm|alright|all right|yeah|so|let me see|let's see|sure|no problem)(\\W+|$))+$";
// 문장이 중간에 끊긴 채 멈춘 경우. 음성 인식이 마침표를 붙여도 끝난 문장으로 보지 않는다.
export const UNFINISHED =
  "\\b(and|or|but|the|a|an|to|for|of|on|at|in|with|his|her|their|your|my|is|are|because|can you|can i|could you|do you|do you want|did you|how about|what about|i can|i do|so the)\\W*$";
// 상대방이 잠시 확인하겠다고 한 경우
export const CHECKING =
  "(let me (check|see|look|pull)[^.?!]{0,40}|one (moment|second|sec|minute)|just a (moment|second|sec|minute)|hold on|bear with me)\\W*$";

// 통화 모델. gpt-4.1 계열은 2027-01-14에 종료되므로 Vapi 권장 모델인 Sapien을 쓴다.
// 문제가 있으면 Vercel 환경변수 CALL_MODEL=gpt-6-luna 로 코드 수정 없이 바꿀 수 있다.
export function buildCallModel(systemPrompt: string, choice = process.env.CALL_MODEL) {
  const messages = [{ role: "system" as const, content: systemPrompt }];
  if (choice === "gpt-6-luna") {
    return {
      provider: "openai" as const,
      model: "gpt-6-luna" as const,
      reasoningEffort: "none" as const,
      temperature: 0.3,
      messages,
    };
  }
  return { provider: "vapi" as const, model: "sapien", messages };
}

export function buildAssistant(opts: {
  systemPrompt: string;
  serverUrl: string;
}) {
  return {
    // 상대방이 받아서 말하기 전에는 먼저 말하지 않는다.
    firstMessage: "",
    firstMessageMode: "assistant-waits-for-user" as const,
    backgroundSound: "off" as const,
    backgroundDenoisingEnabled: true,
    // 대기 중 침묵만으로는 끊지 않는다. 최대 통화 시간과 같은 10분까지 기다린다.
    silenceTimeoutSeconds: 600,
    maxDurationSeconds: 600,
    startSpeakingPlan: {
      // 최소 대기 시간. 끝난 문장에는 이 속도로 답한다.
      waitSeconds: 1.6,
      smartEndpointingPlan: {
        provider: "livekit" as const,
        // x는 상대방이 아직 말하는 중일 확률. 덜 끝난 말일수록 더 오래 기다린다.
        waitFunction: "700 + 4000 * max(0, x-0.5)",
      },
      customEndpointingRules: [
        {
          type: "both" as const,
          assistantRegex: WAITING_LINE,
          assistantRegexOptions: IGNORE_CASE,
          customerRegex: FILLER_ONLY,
          customerRegexOptions: IGNORE_CASE,
          timeoutSeconds: 10,
        },
        { type: "customer" as const, regex: UNFINISHED, regexOptions: IGNORE_CASE, timeoutSeconds: 3 },
        { type: "customer" as const, regex: CHECKING, regexOptions: IGNORE_CASE, timeoutSeconds: 2.5 },
      ],
    },
    stopSpeakingPlan: {
      // 상대방이 두 단어를 말하면 바로 멈춘다. okay, yeah 같은 맞장구에는 멈추지 않는다.
      numWords: 2,
      backoffSeconds: 2,
    },
    voice: { provider: "vapi" as const, voiceId: "Kai", speed: 0.86 },
    transcriber: { provider: "soniox" as const, model: "stt-rt-v6" as const },
    model: buildCallModel(opts.systemPrompt),
    serverUrl: opts.serverUrl,
    serverMessages: ["status-update" as const, "transcript" as const, "end-of-call-report" as const],
  };
}

export function takeoverStartedNote(fullName: string, firstName: string) {
  return `TAKEOVER STARTED: ${fullName} is now speaking directly with the other person. Do not respond until told otherwise. You remain ${firstName}'s assistant, never the agent.`;
}

export function takeoverEndedNote(firstName: string, mission?: string | null) {
  return `TAKEOVER ENDED: ${firstName} has finished speaking and you are ${firstName}'s assistant on this call again. The other person still works for the business you called. Everything said while you were quiet counts: treat whatever ${firstName} agreed to as settled, even if it differs from the Mission, and do not ask about it again. Original mission: ${
    mission || "continue the request"
  }. Ask only about mission items that are still open. If nothing is open, read back the final details once, wait for them to confirm, then say goodbye.`;
}

// 볼일이 끝난 뒤에도, 남은 뒤에도 어색하지 않은 복귀 멘트
export function takeoverReturnLine(firstName: string) {
  return `Hi, it's ${firstName}'s assistant again. Is there anything else you need from us?`;
}
