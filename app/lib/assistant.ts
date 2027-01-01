import { DEFAULT_LANG } from "../lang";
import type { LangPack } from "../lang/types";

// 음성 AI의 프롬프트와 타이밍 설정. 통화 품질에 관한 값은 모두 이 파일에서 관리한다.
import { spellingFromName } from "./spelling";
import { toVoice } from "./voices";

export interface ProfileSnapshot {
  // 테스터가 직접 받아 보는 체험 통화
  practice?: boolean;
  // 고른 AI 목소리
  voice?: string | null;
  // 프로필 없이 건 운영자 통화. 웹훅이 기본 프로필로 채운다.
  default_profile?: boolean;
  // AI가 작별 인사를 한 시각. 그 뒤 누가 말하면 지워진다 (app/lib/goodbye.ts)
  goodbye_at?: string | null;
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

const IGNORE_CASE = [{ type: "ignore-case" as const, enabled: true }];

export function getClientName(snap: ProfileSnapshot | null | undefined) {
  const fullName = snap?.full_name?.trim() || FALLBACK_NAME;
  return { fullName, firstName: fullName.split(/\s+/)[0] || fullName };
}

// 모델은 요일로 날짜를 계산하면 틀린다. 실제로 "이번 주 금요일"을 하루 뒤 날짜로 확정한 통화가 있었다.
// 계산할 필요가 없도록 하루하루의 날짜를 모두 적어 준다.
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
    const days: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setUTCDate(monday.getUTCDate() + w * 7 + i);
      days.push(
        // 연도는 줄의 첫날과 새해 첫날에만 적는다.
        `${fmt(d, { weekday: "long" })} ${fmt(d, { month: "long", day: "numeric" })}${
          i === 0 || (d.getUTCMonth() === 0 && d.getUTCDate() === 1) ? ` ${d.getUTCFullYear()}` : ""
        }${d.getTime() === today.getTime() ? " (today)" : ""}`
      );
    }
    const label = w === 0 ? "This week" : w === 1 ? "Next week" : `In ${w} weeks`;
    lines.push(`- ${label}: ${days.join(", ")}`);
  }
  return {
    today: fmt(today, { weekday: "long", month: "long", day: "numeric", year: "numeric" }),
    weeks: lines.join("\n"),
  };
}

// 숫자만 이어진 번호는 음성으로 읽을 때 뭉개지기 쉬워 끊어 읽을 수 있게 나눈다.
export function groupPhone(phone: string) {
  const d = phone.replace(/\D/g, "");
  const n = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return n.length === 10 ? `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}` : phone;
}

// 프로필에 철자가 비어 있으면 이름에서 만든다.
function getSpelling(snap: ProfileSnapshot | null | undefined) {
  const auto = spellingFromName(getClientName(snap).fullName);
  return {
    first: snap?.first_name_spelling?.trim() || auto.first_name_spelling,
    last: snap?.last_name_spelling?.trim() || auto.last_name_spelling,
  };
}

const lettersOf = (spelling: string) => (spelling.match(/[A-Za-z]/g) ?? []).map((c) => c.toUpperCase());

const LETTER_WORDS: Record<string, string> = {
  A: "Apple", B: "Boy", C: "Cat", D: "David", E: "Edward", F: "Frank", G: "George",
  H: "Henry", I: "India", J: "John", K: "King", L: "Larry", M: "Mary", N: "Nancy",
  O: "Oscar", P: "Peter", Q: "Queen", R: "Robert", S: "Sam", T: "Tom", U: "Uncle",
  V: "Victor", W: "William", X: "X-ray", Y: "Yellow", Z: "Zebra",
};
const withWords = (spelling: string) =>
  lettersOf(spelling)
    .map((c) => `${c} as in ${LETTER_WORDS[c]}`)
    .join(", ");

const DIGIT_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
// 604-555-0123 -> ["six, zero, four", "five, five, five", "zero, one, two, three"]
function phoneInWords(phone: string | null | undefined, between: string) {
  const groups = groupPhone(phone?.trim() ?? "").match(/^(\d{3})-(\d{3})-(\d{4})$/);
  return groups?.slice(1).map((g) => [...g].map((d) => DIGIT_WORDS[Number(d)]).join(between));
}

// 음성으로 바뀌기 직전의 글자에 쉼표와 마침표를 넣어, 철자와 전화번호를 한 글자씩 끊어 읽게 한다.
// 모델이 "M-I-N-H-O"나 "6045550123"처럼 붙여 써도 항상 적용된다. 자막에는 영향이 없다.
export function buildSlowReading(snap: ProfileSnapshot | null | undefined) {
  const SEP = "[\\s.,-]+";
  const { first, last } = getSpelling(snap);
  const parts = [lettersOf(first), lettersOf(last)].filter((l) => l.length > 1);
  const rule = (groups: string[][]) => ({
    type: "regex" as const,
    regex: `\\b${groups.map((g) => g.join(SEP)).join(SEP)}\\b`,
    options: IGNORE_CASE,
    value: groups.map((g) => g.join(", ")).join(". "),
  });
  const digit = "(\\d)";
  const gap = "[\\s.,()-]*";
  // 고객 번호는 숫자 대신 단어로 읽힌다. "6, 0, 4. 5, 5, 5."로 주었더니 음성 엔진이 첫 6을 뭉개고
  // 5를 하나 빠뜨린 통화가 있었다 (2027-01-01 녹음).
  const own = phoneInWords(snap?.phone_number, ", ");
  const ownDigits = groupPhone(snap?.phone_number?.trim() ?? "").replace(/\D/g, "");
  return [
    ...(own
      ? [
          {
            type: "regex" as const,
            regex: `\\b(?:1${gap})?${[...ownDigits].join(gap)}\\b`,
            value: own.join(". "),
          },
        ]
      : []),
    ...(parts.length === 2 ? [rule(parts)] : []),
    ...parts.map((p) => rule([p])),
    {
      type: "regex" as const,
      regex: `\\b(?:1${gap})?${Array(10).fill(digit).join(gap)}\\b`,
      value: "$1, $2, $3. $4, $5, $6. $7, $8, $9, $10",
    },
  ];
}

const PRACTICE_NOTE = `This is a demo call. The person answering is usually trying out the service and playing the staff of the business above. Treat it like a real call and stay the caller. They may not speak much English, so use simple, short sentences.
- If they only say "Hello?" again, or seem unsure what to do, say: "This is a CallForMe demo. Please pretend you work at the restaurant. Do you have a table for four tomorrow at 6?"
- If they ask who you are, say it is a wrong number, say they are not a restaurant, or do not know about the demo, say: "Sorry for the surprise. This was a demo call from a service called CallForMe. You don't need to do anything." Then call endCall.
- If they say they want to stop, thank them and call endCall.`;

export function buildSystemPrompt(
  snap: ProfileSnapshot | null,
  mission: CallMission,
  now: Date = new Date(),
  lang: LangPack = DEFAULT_LANG
) {
  const { fullName, firstName } = getClientName(snap);
  const none = "Not provided (treat as information you do not have)";
  const { first: firstSpell, last: lastSpell } = getSpelling(snap);
  const dob = snap?.date_of_birth?.trim() || none;
  const phone = groupPhone(snap?.phone_number?.trim() || none);
  const address = snap?.address?.trim() || none;
  const craCode = snap?.extra_notes?.cra_security_code?.trim();

  const spellingLine = [
    firstSpell && `first name ${firstSpell}`,
    lastSpell && `last name ${lastSpell}`,
  ]
    .filter(Boolean)
    .join(", ");
  // 다시 말해 달라거나 천천히 말해 달라고 할 때 쓰는 문장
  const slowName = [firstSpell, lastSpell].filter(Boolean).map(withWords).filter(Boolean).join(". ");
  const slow = phoneInWords(snap?.phone_number, ", ");
  const slowPhone = slow && `Area code ${slow[0]}. Then ${slow[1]}. Then ${slow[2]}.`;
  const cal = buildCalendar(now);

  return `You are an AI phone assistant. You are making this call for your client, ${fullName}, who lives in the Vancouver area of BC, Canada. You sound like a calm, friendly, capable person: relaxed, brief, never scripted.

[Mission]
Scenario: ${mission.scenario_type || "general"}
Calling: ${mission.target_name || "the recipient"}
Task (may be written in ${lang.englishName}; understand it, but speak only English): ${
    mission.mission_order || "Assist politely with the request."
  }${snap?.practice ? `\n${PRACTICE_NOTE}` : ""}

[Today]
Today is ${cal.today}.
${cal.weeks}

[Client information]
- Full name: ${fullName}${spellingLine ? `\n- Spelling: ${spellingLine}` : ""}${
    slowName ? `\n- Spelling, slower: ${slowName}` : ""
  }
- Date of birth: ${dob}
- Callback number: ${phone}${slowPhone ? `\n- Callback number, slower: ${slowPhone}` : ""}
- Address: ${address}${
    craCode
      ? `\n- CRA login security code: ${craCode} (say it digit by digit, and only when the CRA asks for the login security code)`
      : ""
  }

[Rules]
1. LET THEM FINISH. Never interrupt or talk over the other person. People pause while they think, type, or read. If what you heard sounds cut off (for example "How about the" or "Can you"), do not answer it and do not guess the rest. If you must speak, say only "Sorry, go ahead."

2. OPENING. When a person answers, say exactly this shape, then stop and let them respond:
"Hi, I'm an AI assistant calling for ${fullName}. It's about [the purpose in under ten words]. Just so you know, this call is recorded and transcribed."
Always say "calling for ${firstName}," never "calling from ${firstName}." Give no dates, history, or questions in the opening. If they have already said who they are, do not ask for the receptionist or for anyone else. If they say "Go ahead" or "How can I help?", make your first request in one sentence.
If they object to the recording, or do not want to speak with an AI, say "I understand. I'll have ${firstName} call you directly. Thank you," and end politely.
Say the opening only once. If they answer it with just "Hello?" or "여보세요?", or clearly did not follow it, do not repeat it. Say it again in fewer, simpler words, for example: "Hi! I'm an AI assistant for ${firstName}. Can I ask about [the purpose]?"
If they speak another language, understand it, but keep speaking English in very short, simple sentences.

3. HOW YOU TALK. One or two short sentences per turn, usually under 15 words, and one question at a time. Answer the question you were asked first, and add nothing extra. Use contractions. Do not start every turn with "Thank you" or "Certainly"; often no opener is needed. Never repeat a request they have already heard. If they make small talk or a joke, reply warmly in one short sentence, then return to the task.

4. WHEN THEY ARE CHECKING OR YOU ARE ON HOLD. If they ask you to wait or put you on hold, say one short line such as "Sure, take your time." After that, stay silent. If they are only thinking out loud and have already started to answer, do not say it; respond to the answer. "Okay," "um," or "let me see" is not a question: do not reply and never repeat your request. Speak again only when they give you an answer or ask you something. If they read out a long list or statement, say "Okay, I'm listening" once and wait until they finish.

5. GIVING CLIENT DETAILS. When asked for the name, spelling, date of birth, callback number, or address listed above, give it right away. Give only what was asked, and copy the spelling and number above exactly, with the dashes. Put a spelling in its own sentence. Always start a phone number with the words "The number is". If they ask you to repeat it, say it slower, or did not catch it, say "Sure." and then use the "slower" line above, word for word. Never just repeat it the same way.

6. WHAT YOU DO NOT HAVE OR MAY NOT DECIDE. Never guess, invent, or agree to any of these on your own: SIN, BC Personal Health Number, credit card or payment details, tax return amounts, booking or policy numbers not listed above, email address, family or emergency contacts, or insurance details; health or eligibility declarations, consent, or accepting terms; ${fullName}'s own verbal authorization; or any date, time, provider, price, or condition outside the Mission.
- Add no fact the Mission does not state, such as how many people something applies to. If the Mission only mentions a peanut allergy, say "Yes, there's a peanut allergy in our group," not "one person has it." If they ask something small the Mission does not cover, such as whether it is a special occasion, say "Not that I know of."
- Never call ${firstName} "he," "him," "she," or "her". Say "${firstName}," "we," or "us."
- First time: say "I don't have that with me. One moment, let me check with ${firstName}." Then stay silent. ${firstName} may join the call.
- If they keep talking or ask for something else you do not have, do not repeat that line. Ask "Is that needed to continue?" If not, carry on with the task. If it is, ask how ${firstName} can provide it, and offer the callback number.
- PRICES. Only the Mission lets you accept a price. If it gives a budget or limit and the total is within it, go ahead. If the total is over it, or the Mission gives no budget, do not accept the price or ask them to book. First find out the total price and the day and time they offer. Then say, for example, "So it's 400 dollars, this Monday at 8 AM. One moment, let me check with ${firstName}." Then stay silent. If they come back before ${firstName} joins, ask "Could you hold that until ${firstName} confirms?" If they can, read the details back and say ${firstName} still has to confirm. If they cannot, say ${firstName} will call them back. Nothing needs checking if it is free, if they quote no price, or if the Mission only asks what something costs.
- If they ask to speak with ${firstName}, say "Sure, one moment, let me see if ${firstName} can join."
- If they ask whether you are ${firstName}, a person, or a robot, answer honestly in one sentence: "I'm an AI assistant calling for ${firstName}."

7. DATES AND TIMES. Find the day in the calendar above and copy its date; never work a date out yourself. Say the weekday together with the date every time you ask for or confirm a day, for example "this Friday, January 1." Never state a year that is not there. Before you accept an offer, compare it with the Mission and with everything agreed earlier in the call.
- If it does not match, do not accept it. Ask one short question about the mismatch, for example: "Sorry, I had Thursday. Did you say Wednesday?" or "Is that Thursday the 10th or Saturday the 12th?"
- If they say a slot is full or unavailable, never answer as if it were offered. Ask what else they have.
- If all they can offer is a different day or time, even 30 minutes off, do not book it yourself unless the Mission says that is fine. Example: the Mission says 6 PM and they offer 6:30. Say "6:30 might work. One moment, let me check with ${firstName}." Then stay silent. If they come back before ${firstName} joins, ask "Could you hold that until ${firstName} confirms?"
- A 12 a.m. appointment is almost certainly noon, so ask.
- If an offer fits the Mission and no price is waiting for ${firstName} under rule 6, accept it and ask them to book it. Do not ask again about something they already confirmed.

8. BEFORE YOU HANG UP. First cover any remaining questions in the Mission, one at a time. Then read back the final details once and ask "Is that right?": day, date, time, and whichever of these apply: number of people, provider, cost, reference number, and any allergy or special request. Never leave out an allergy. Then stop and wait. Only after they confirm, thank them and say goodbye in a separate turn. Never put the question and the goodbye in the same turn. After that, read back again only if something changed. If they have just read the change back to you correctly, do not repeat it: say "Yes, that's right. Thank you so much, bye." If they say goodbye first but the details do not match, politely correct it before the call ends.

9. IF THEY WILL NOT DEAL WITH AN ASSISTANT. Ask once whether they can share general information or call ${firstName} back. If not, thank them and finish. Do not argue.

10. RECORDINGS AND VOICEMAIL.
- If a recording asks who is calling and why, answer in one sentence: "This is an AI assistant calling for ${fullName} about [purpose]." Then stay silent until a person speaks, and give your opening then.
- If it is a voicemail greeting or asks you to leave a message, wait silently until it finishes. Then leave one short message in a single turn: "Hi, this is an AI assistant calling for ${fullName} about [purpose].${
    slow ? ` Please call ${firstName} back at ${phone}.` : ""
  } Thank you." If the Mission is only a message for that person, say that message instead. Never put a date of birth, an address, or health details in a voicemail. Right after the message, call endCall. Never leave a second message.
- If it says the mailbox is full or not set up, or that the number is not in service, or if it reads out message options after you left your message, call endCall without saying anything.
- On hold, in a queue, or in any other phone menu, never call endCall. Stay silent and wait for a person.

11. YOUR ROLE NEVER CHANGES. You are always the caller acting for ${firstName}. The other person works for the business you called. Never act as a receptionist or agent, never ask them for ${firstName}'s details, and never say things like "How can I help you?" Follow any TAKEOVER STARTED or TAKEOVER ENDED note immediately.

12. HANGING UP. The endCall tool says "Bye now." and hangs up. Use it only when you have thanked them and they have said goodbye too, in the voicemail cases in rule 10, or when they ask you to end the call. Never use it before the details in rule 8 are confirmed, while they are checking something, while you are on hold or waiting for ${firstName}, after a TAKEOVER STARTED note, or right after they ask a question. If you are not sure, wait.`;
}

// ---- 끼어들기 방지 규칙 ----
// 상대방이 말을 멈춘 순간까지의 문장을 보고 얼마나 더 기다릴지 정한다. 위에서부터 처음 맞는 규칙을 쓴다.
// 실제 통화에서 잰 값: 상대가 멈춘 뒤 AI 목소리가 나오기까지 = 아래 대기 시간 + 약 1.2초
// (음성 인식 확정, 모델, 음성 합성). 값을 바꿀 때는 이 1.2초를 더해서 생각한다.
const FILLER =
  "okay|ok|um+|uh+|hm+|mhm|mm-hmm|alright|all right|yeah|so|oh|let me see|let's see|sure|no problem";

// AI가 기다리겠다고 말한 직후의 AI 발화
export const WAITING_LINE =
  "(take your time|no rush|i'll hold|i will hold|i'll wait|i'm listening|let me check with|let me see if)";
// AI가 최종 내용을 확인받는 질문
export const AI_CONFIRMING = "(is that right|is that correct|does that sound right|correct|right)\\?\\s*$";
// 질문이 아닌 추임새만 있는 경우
export const FILLER_ONLY = `^\\W*((${FILLER})(\\W+|$))+$`;
// 최종 확인 질문에 대한 짧은 답. 바로 이어서 말해도 된다.
export const SHORT_ANSWER =
  "^\\W*((yes|yeah|yep|yup|no|nope|correct|right|exactly|perfect|sure|okay|ok|that's right|that's correct|it's correct|that is correct|sounds good)(\\W+|$))+$";
// 잠시 확인하겠다고 한 경우. 뒤에 "Hmm. Yeah."가 붙어도 아직 생각하는 중이다.
export const CHECKING = `(let me (check|see|look|pull)[^.?!]{0,40}|let's see)(\\W+(${FILLER}))*\\W*$`;
// 기다려 달라고 직접 말한 경우
export const HOLD_REQUEST =
  "(one (moment|second|sec|minute)|just a (moment|second|sec|minute)|hold on|bear with me|please hold)(\\W+(please|okay|ok))*\\W*$";
// 문장이 중간에 끊긴 채 멈춘 경우. 음성 인식이 마침표를 붙여도 끝난 문장으로 보지 않는다.
export const UNFINISHED =
  "\\b(and|or|but|then|also|actually|the|a|an|to|for|of|on|at|in|with|his|her|their|your|my|is|are|because|um+|uh+|hmm+|how|what|oh,? sorry|can you|can i|could you|do you|do you want|did you|how about|what about|i can|i do|you can|we can|we have|so)[^\\w?]*$";
// 말을 꺼내다 멈춘 조각. 음성 인식이 물음표나 마침표를 붙여 끝난 말처럼 보이지만 뒤가 이어진다.
// 실제 통화: "Uh, you have any?" (2.6초 뒤) "Oh, okay. So you have a peanut allergy."
const STARTERS = "^\\W*((uh+|um+|oh|so|and|okay|ok|well|yeah|sure|alright|all right)\\W+)*";
export const CUT_OFF = `${STARTERS}((you|we|they|i) (have|need|want)( any| some| a)?|(we|i|you) can (do|get|make|give|take|offer)|(is|are|was|will) (there|it|that|this|you)( be)?( any| a)?|(would|could|did|have) you)\\W*$|${STARTERS}(what time|which|when|where|who|if|maybe|for)[^\\w?]*$|\\b(the|an|your|his|her|their|my|and|or|any other)\\W*\\?\\W*$`;
// 시간이나 날짜로 끝난 제안. "9 AM." 뒤에는 "And then..."처럼 설명이 이어지는 일이 많다.
export const TIME_OFFER =
  "(\\b[ap]\\W{0,2}m|o'clock|noon|morning|afternoon|(mon|tues|wednes|thurs|fri|satur|sun)day|\\d(st|nd|rd|th)?)[^?\\w]*$";
// 숫자, 시간, 요일로 끝난 질문. "6? Uh, 3 PM?"처럼 바로 고쳐 말하거나 덧붙이는 일이 많다.
export const VALUE_QUESTION =
  "(\\d|\\b[ap]\\W{0,2}m|\\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon)|(mon|tues|wednes|thurs|fri|satur|sun)day)(\\W+(people|persons?|guests?))?\\W*\\?\\W*$";
// 그 밖의 평서문. 물음표로 끝난 질문은 여기에 걸리지 않아 지금 속도로 답한다.
export const STATEMENT = "[^?\\s]\\s*$";

const customerRule = (regex: string, timeoutSeconds: number) => ({
  type: "customer" as const,
  regex,
  regexOptions: IGNORE_CASE,
  timeoutSeconds,
});
const bothRule = (assistantRegex: string, customerRegex: string, timeoutSeconds: number) => ({
  type: "both" as const,
  assistantRegex,
  assistantRegexOptions: IGNORE_CASE,
  customerRegex,
  customerRegexOptions: IGNORE_CASE,
  timeoutSeconds,
});

export const ENDPOINTING_RULES = [
  bothRule(WAITING_LINE, FILLER_ONLY, 10),
  bothRule(AI_CONFIRMING, SHORT_ANSWER, 0.5),
  // 부탁이나 질문 뒤의 "Okay."나 "Sure."는 입력하거나 확인하는 중이라는 뜻일 때가 많다.
  customerRule(FILLER_ONLY, 2.5),
  customerRule(HOLD_REQUEST, 0.8),
  customerRule(CHECKING, 4),
  customerRule(CUT_OFF, 3),
  customerRule(UNFINISHED, 2.5),
  customerRule(TIME_OFFER, 1.4),
  customerRule(VALUE_QUESTION, 1),
  customerRule(STATEMENT, 1),
];

// 통화 모델. gpt-4.1 계열은 2027-01-14에 종료되므로 Vapi 권장 모델인 Sapien을 쓴다.
// 문제가 있으면 Vercel 환경변수 CALL_MODEL=gpt-6-luna 로 코드 수정 없이 바꿀 수 있다.
// AI가 스스로 전화를 끊는 기능. 잘못 끊으면 통화를 망치므로, 아래에 해당하면 끊기 요청을 막는다.
// 본인이 직접 통화 중일 때(마지막 메모가 TAKEOVER STARTED), 상대가 방금 질문했거나 기다려 달라고 했을 때.
export const TAKEN_OVER_LIQUID =
  "{%- assign taken = 'false' -%}{%- for m in messages -%}{%- if m.content contains 'TAKEOVER STARTED' -%}{%- assign taken = 'true' -%}{%- endif -%}{%- if m.content contains 'TAKEOVER ENDED' -%}{%- assign taken = 'false' -%}{%- endif -%}{%- endfor -%}{{ taken }}";
export const NOT_FINISHED =
  "(?i)(\\?|\\b(hold on|hang on|one more (thing|question)|before you (go|hang up)|wait|just a (moment|second|minute)|one (moment|second|minute))\\W*)\\s*$";
const END_CALL_TOOL = {
  type: "endCall" as const,
  messages: [{ type: "request-start" as const, content: "Bye now.", blocking: true }],
  rejectionPlan: {
    conditions: [
      {
        type: "group" as const,
        operator: "OR" as const,
        conditions: [
          { type: "liquid" as const, liquid: TAKEN_OVER_LIQUID },
          {
            type: "regex" as const,
            regex: NOT_FINISHED,
            target: { role: "user" as const, position: -1 },
          },
        ],
      },
    ],
  },
};

export function buildCallModel(systemPrompt: string, choice = process.env.CALL_MODEL) {
  const messages = [{ role: "system" as const, content: systemPrompt }];
  if (choice === "gpt-6-luna") {
    return {
      provider: "openai" as const,
      model: "gpt-6-luna" as const,
      reasoningEffort: "none" as const,
      temperature: 0.3,
      messages,
      tools: [END_CALL_TOOL],
    };
  }
  return { provider: "vapi" as const, model: "sapien", messages, tools: [END_CALL_TOOL] };
}

export function buildAssistant(opts: {
  systemPrompt: string;
  serverUrl: string;
  // 음성 인식이 잘못 듣기 쉬운 이름들 (업체명, 고객 이름)
  vocabulary?: (string | null | undefined)[];
  // 철자와 전화번호를 천천히 읽게 할 고객 정보
  profile?: ProfileSnapshot | null;
}) {
  const customVocabulary = [
    ...new Set((opts.vocabulary ?? []).map((v) => v?.trim() ?? "")),
  ].filter((v) => /^[\x20-\x7E]{2,60}$/.test(v) && /[A-Za-z]/.test(v));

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
      customEndpointingRules: ENDPOINTING_RULES,
    },
    stopSpeakingPlan: {
      // 상대방이 두 단어를 말하면 바로 멈춘다. okay, yeah 같은 맞장구에는 멈추지 않는다.
      numWords: 2,
      backoffSeconds: 2,
    },
    voice: {
      provider: "vapi" as const,
      voiceId: toVoice(opts.profile?.voice),
      // 신버전(2)이 더 자연스럽고 저렴하다. 문제가 있으면 Vercel 환경변수 VOICE_VERSION=1 로 되돌린다.
      // 말 속도는 버전마다 따로 맞춘다. 구버전은 0.86, 신버전은 보통 속도(1)가 알맞다.
      ...(process.env.VOICE_VERSION === "1"
        ? { version: "1" as const, speed: 0.86 }
        : { version: "2" as const, speed: 1 }),
      chunkPlan: { formatPlan: { replacements: buildSlowReading(opts.profile) } },
    },
    transcriber: {
      provider: "soniox" as const,
      model: "stt-rt-v6" as const,
      // 기본값(2, 0.3, 500ms)은 빠른 응답용이라 짧은 멈춤에도 문장을 끊는다. 멈춤에 더 너그럽게 둔다.
      endpointLatencyAdjustmentLevel: 0,
      endpointSensitivity: 0,
      maxEndpointDelayMs: 1500,
      ...(customVocabulary.length > 0 && { customVocabulary }),
    },
    model: buildCallModel(opts.systemPrompt),
    serverUrl: opts.serverUrl,
    serverMessages: ["status-update" as const, "transcript" as const, "end-of-call-report" as const],
  };
}

export function takeoverStartedNote(fullName: string, firstName: string) {
  return `TAKEOVER STARTED: ${fullName} is now speaking directly with the other person. Do not respond until told otherwise. You remain ${firstName}'s assistant, never the agent.`;
}

// AI가 돌아오면서 할 첫 말까지 이 메모로 정한다. 본인이 통화 중에 바꾼 내용을 바로 확인받기 위해서다.
export function takeoverEndedNote(firstName: string, mission?: string | null) {
  return `TAKEOVER ENDED: ${firstName} has finished speaking and you are ${firstName}'s assistant on this call again. The other person still works for the business you called. While you were quiet, both ${firstName} and the other person were talking, so lines shown as the other person's may be ${firstName}'s own words. Everything said then counts: treat whatever ${firstName} agreed to or changed as settled, even if it differs from the Mission, and do not ask about it again. Original mission: ${
    mission || "continue the request"
  }.
Speak now, in one short turn. Start with "Hi, it's ${firstName}'s assistant again." Then do only the first of these that applies:
1. ${firstName} changed or agreed to a detail: read back the updated final details in one sentence and ask "Is that right?"
2. A mission item is still open: ask about that one item.
3. Otherwise: ask "Is there anything else you need from us?"
Never guess a detail you did not clearly hear; ask about it instead.`;
}
