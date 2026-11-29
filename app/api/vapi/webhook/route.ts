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

async function translateLine(text: string, lang: string): Promise<string> {
  if (!process.env.OPENAI_API_KEY || lang === "None") return "";
  try {
    const r = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: `Translate to natural, polite ${lang}. Output only the translation.`,
        },
        { role: "user", content: text },
      ],
    });
    return r.choices[0]?.message?.content?.trim() ?? "";
  } catch {
    return "";
  }
}

async function summarizeCall(transcript: string, lang: string): Promise<string> {
  if (!process.env.OPENAI_API_KEY) return "통화 종료 (OpenAI 키 확인 필요)";
  const target = lang === "None" ? "Korean" : lang;
  try {
    const r = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content: `Summarize this phone call transcript in ${target} in 3-4 concise bullet points. Include confirmed date/time, fee/cost, reference number, and any follow-up action needed by Dongwoo Go.`,
        },
        { role: "user", content: transcript },
      ],
    });
    return r.choices[0]?.message?.content?.trim() ?? "";
  } catch {
    return "";
  }
}

export async function POST(req: Request) {
  try {
    const payload = await req.json();
    const message = payload.message ?? payload;
    const type = message.type;
    const vapiCallId = message.call?.id;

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
        const translationKo = await translateLine(transcriptEn, "Korean");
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
        ? await summarizeCall(fullTranscript, "Korean")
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