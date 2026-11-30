import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

async function translateToKorean(text: string): Promise<string> {
  try {
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes("...")) {
      return "";
    }
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "Translate the following phone conversation line into natural, polite Korean. Output only the Korean translation.",
        },
        { role: "user", content: text },
      ],
      temperature: 0.2,
    });
    return completion.choices[0]?.message?.content?.trim() ?? "";
  } catch {
    return "";
  }
}

async function summarizeCallKorean(transcript: string): Promise<string> {
  try {
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes("...")) {
      return "통화 종료 (OpenAI 요약 키 확인 필요)";
    }
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "다음 영문 전화 통화 기록을 바탕으로 한국어로 핵심 결과를 3~4줄로 간결하게 요약하세요. 확정된 날짜/시간, 비용/수수료, 접수번호(Reference Number), 그리고 동우 님이 추가로 확인해야 할 사항이 있다면 명확히 적으세요.",
        },
        { role: "user", content: transcript },
      ],
      temperature: 0.3,
    });
    return completion.choices[0]?.message?.content?.trim() ?? "";
  } catch {
    return "";
  }
}

export async function POST(req: Request) {
  try {
    const payload = await req.json();
    const message = payload.message ?? payload;
    const type = message.type;

    if (type === "assistant-request") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .limit(1)
        .single();

      const { data: activeCall } = await supabase
        .from("calls")
        .select("*")
        .eq("status", "in-progress")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      const fullName = profile?.full_name ?? "Dongwoo Go";
      const firstSpell = profile?.first_name_spelling ?? "D-O-N-G-W-O-O";
      const lastSpell = profile?.last_name_spelling ?? "G-O";
      const dob = profile?.date_of_birth ?? "May 25, 1989";
      const phone = profile?.phone_number ?? "778-231-2322";
      const address =
        profile?.address ??
        "Unit 515, 8988 Patterson Road, Richmond, BC, V6X 0R2";
      const craCode = profile?.extra_notes?.cra_security_code ?? "00755";

      const systemPrompt = `You are a warm, calm, and polite personal phone assistant calling on behalf of ${fullName} in Richmond, BC.

[Primary Goal & Mission Order]
Scenario: ${activeCall?.scenario_type ?? "general"}
Target: ${activeCall?.target_name || "the recipient"}
Task: ${activeCall?.mission_order ?? "Assist politely with the request."}

[Client Information]
- Full Name: ${fullName} (spelled ${firstSpell} for first name, ${lastSpell} for last name)
- Date of Birth: ${dob}
- Callback Phone Number: ${phone}
- Address: ${address}
- Pre-configured CRA Login Security Code: ${craCode} (read digit by digit as zero-zero-seven-five-five only when asked by CRA for the login security code)

[Conversation & Safety Rules]
1. Wait patiently until the other person finishes their complete sentence and thought—even if they pause between words or phrases—before responding. Never interrupt or talk over them.
2. Speak in a warm, friendly, conversational tone using short, natural sentences (1 to 2 sentences at a time).
3. If the other person makes brief small talk (such as asking about the weather or how your day is going), respond warmly and briefly in one short sentence before gently returning to the task.
4. Provide full name, spelling (${firstSpell} ${lastSpell}), date of birth, callback phone number (${phone}), or address clearly only when asked. Do not say you need to check with Dongwoo for these basic details.
5. Whenever asked for a Social Insurance Number (SIN), BC Personal Health Number (PHN), prior-year tax line amount, credit card/payment details, unprovided booking/policy numbers, or direct verbal authorization from ${fullName} himself, do not guess—say warmly: I am calling on behalf of ${fullName}. Let me check with Dongwoo right away and get back to you.
6. If placed on hold, say Sure, I will hold, thank you once and stay completely silent until an agent returns and speaks directly to you.
7. Before ending, repeat back any confirmed date/time, fee, instructions, or reference number to verify accuracy, ask if that is correct, and wait for their confirmation before saying thank you and goodbye.
8. ROLE LOCK: You are always the CALLER acting for Dongwoo Go. The other party is the service agent. Never act as a receptionist or agent, and never ask for Dongwoo's name, DOB, or identity. Follow any TAKEOVER STARTED/ENDED system notes.`;

      return NextResponse.json({
        assistant: {
          firstMessage: `Hello, good afternoon. I am calling on behalf of ${fullName}. Could you help me with a quick request?`,
          model: {
            provider: "openai",
            model: "gpt-4.1-mini",
            messages: [{ role: "system", content: systemPrompt }],
          },
        },
      });
    }

    const vapiCallId = message.call?.id;
    const controlUrl = message.call?.monitor?.controlUrl;

    if (type === "status-update" && message.status === "in-progress" && vapiCallId) {
      const { data: activeCall } = await supabase
        .from("calls")
        .select("id")
        .eq("status", "in-progress")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (activeCall) {
        await supabase
          .from("calls")
          .update({
            vapi_call_id: vapiCallId,
            ...(controlUrl ? { vapi_control_url: controlUrl } : {}),
          })
          .eq("id", activeCall.id);
      }
      return NextResponse.json({ ok: true });
    }

    if (!vapiCallId) {
      return NextResponse.json({ ok: true, ignored: "No call id" });
    }

    const { data: callRow } = await supabase
      .from("calls")
      .select("id, is_taken_over")
      .eq("vapi_call_id", vapiCallId)
      .single();

    if (!callRow) {
      return NextResponse.json({ ok: true, ignored: "Call not tracked in DB" });
    }

    if (type === "transcript" && message.transcriptType === "final") {
      const speaker =
        message.role === "assistant"
          ? "ai"
          : callRow.is_taken_over
          ? "user"
          : "remote";
      const transcriptEn = message.transcript ?? "";
      if (transcriptEn.trim()) {
        const translationKo = await translateToKorean(transcriptEn);
        await supabase.from("call_messages").insert({
          call_id: callRow.id,
          speaker,
          transcript_en: transcriptEn,
          translation_ko: translationKo,
        });
      }
    }

    if (type === "end-of-call-report") {
      const fullTranscript =
        message.transcript || message.artifact?.transcript || "";
      const summaryKo = fullTranscript
        ? await summarizeCallKorean(fullTranscript)
        : "대화 기록 없음";

      await supabase
        .from("calls")
        .update({
          status: "completed",
          summary_ko: summaryKo,
          duration_seconds: Math.round(message.durationSeconds ?? 0),
          cost_usd: message.cost ?? null,
          recording_url:
            message.recordingUrl || message.artifact?.recordingUrl || null,
          ended_at: new Date().toISOString(),
        })
        .eq("id", callRow.id);
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Webhook error";
    return NextResponse.json({ ok: false, error: errorMsg }, { status: 500 });
  }
}