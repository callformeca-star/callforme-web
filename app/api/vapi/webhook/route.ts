import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import twilio from "twilio";
import {
  buildAssistant,
  buildSystemPrompt,
  getClientName,
  type ProfileSnapshot,
} from "../../../lib/assistant";
import { claimCall, hangUp, samePhone } from "../../../lib/calls";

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
      model: "gpt-6-luna",
      reasoning_effort: "none",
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

async function summarizeCallKorean(transcript: string, clientName: string): Promise<string> {
  try {
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes("...")) {
      return "통화 종료 (OpenAI 요약 키 확인 필요)";
    }
    const completion = await openai.chat.completions.create({
      model: "gpt-6-luna",
      reasoning_effort: "none",
      messages: [
        {
          role: "system",
          content: `다음 영문 전화 통화 기록을 바탕으로 한국어로 핵심 결과를 3~4줄로 간결하게 요약하세요. 확정된 날짜/시간, 비용/수수료, 접수번호(Reference Number), 그리고 ${clientName} 님이 추가로 확인해야 할 사항이 있다면 명확히 적으세요. 통화 중 요일·날짜·시간이 서로 다르게 언급되었거나 상대방이 최종 확인하지 않은 내용은 확정으로 쓰지 말고 맨 앞에 "확인 필요:"로 적으세요.`,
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
      const callerNumber = process.env.TWILIO_CALLER_NUMBER || "+12362424499";
      const from: string = message.call?.customer?.number ?? message.customer?.number ?? "";

      // 우리가 건 통화의 AI 회선은 항상 우리 번호에서 들어온다. 외부에서 걸려온 전화에는 고객 정보를 주지 않는다.
      if (from && !samePhone(from, callerNumber)) {
        return NextResponse.json({
          error:
            "Thanks for calling. This number is only used to place calls for our clients. Please call them back at the number they gave you. Goodbye.",
        });
      }

      const activeCall = message.call?.id ? await claimCall(supabase, message.call.id) : null;
      if (!activeCall) {
        return NextResponse.json({ error: "Sorry, this call could not be connected. Goodbye." });
      }

      let snap = (activeCall.profile_snapshot ?? null) as ProfileSnapshot | null;
      if (!snap) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("*")
          .is("tester_key", null)
          .limit(1)
          .maybeSingle();
        snap = prof as ProfileSnapshot | null;
      }

      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || "https://callforme-web-app.vercel.app";

      return NextResponse.json({
        assistant: buildAssistant({
          systemPrompt: buildSystemPrompt(snap, activeCall),
          serverUrl: `${appUrl}/api/vapi/webhook`,
          vocabulary: [activeCall.target_name, getClientName(snap).fullName],
          profile: snap,
        }),
      });
    }

    const vapiCallId = message.call?.id;
    const controlUrl = message.call?.monitor?.controlUrl;

    if (type === "status-update" && message.status === "in-progress" && vapiCallId) {
      if (controlUrl) {
        await supabase
          .from("calls")
          .update({ vapi_control_url: controlUrl })
          .eq("vapi_call_id", vapiCallId);
      }
      return NextResponse.json({ ok: true });
    }

    if (!vapiCallId) {
      return NextResponse.json({ ok: true, ignored: "No call id" });
    }

    const { data: callRow } = await supabase
      .from("calls")
      .select(
        "id, is_taken_over, summary_ko, profile_snapshot, customer_call_sid, user_participant_sid"
      )
      .eq("vapi_call_id", vapiCallId)
      .maybeSingle();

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
      const { fullName: clientName } = getClientName(
        callRow.profile_snapshot as ProfileSnapshot | null
      );
      const summaryKo = fullTranscript
        ? await summarizeCallKorean(fullTranscript, clientName)
        : callRow.summary_ko || "대화 기록 없음";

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

      // AI 회선만 끝나면 상대방이 빈 회의방에 남는다. 본인이 직접 통화 중일 때는 끊지 않는다.
      if (!callRow.is_taken_over) {
        const client = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);
        await hangUp(client, [callRow.customer_call_sid, callRow.user_participant_sid]);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Webhook error";
    return NextResponse.json({ ok: false, error: errorMsg }, { status: 500 });
  }
}
