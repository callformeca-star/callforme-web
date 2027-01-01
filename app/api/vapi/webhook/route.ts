import { after, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import twilio from "twilio";
import {
  buildAssistant,
  buildSystemPrompt,
  getClientName,
  type ProfileSnapshot,
} from "../../../lib/assistant";
import { callLang } from "../../../lang";
import type { LangPack } from "../../../lang/types";
import { claimCall, hangUp, samePhone } from "../../../lib/calls";
import { hangUpIfQuiet, isGoodbye, markGoodbye } from "../../../lib/goodbye";

// 작별 인사 뒤 잠시 기다렸다가 끊는 일까지 끝낼 시간
export const maxDuration = 30;

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

async function translateLine(text: string, lang: LangPack): Promise<string> {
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
            `Translate the following phone conversation line into natural, polite ${lang.englishName}. Output only the ${lang.englishName} translation.`,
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

async function summarizeCall(
  transcript: string,
  clientName: string,
  lang: LangPack
): Promise<string> {
  try {
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes("...")) {
      return lang.text.server.summaryUnavailable;
    }
    const completion = await openai.chat.completions.create({
      model: "gpt-6-luna",
      reasoning_effort: "none",
      messages: [
        {
          role: "system",
          content: lang.summaryPrompt(clientName),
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
      if (!snap || snap.default_profile) {
        const voice = snap?.voice;
        const { data: prof } = await supabase
          .from("profiles")
          .select("*")
          .is("tester_key", null)
          .limit(1)
          .maybeSingle();
        if (prof) snap = { ...(prof as ProfileSnapshot), voice };
      }

      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || "https://callforme-web-app.vercel.app";

      return NextResponse.json({
        assistant: buildAssistant({
          systemPrompt: buildSystemPrompt(snap, activeCall, new Date(), callLang(activeCall)),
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
      .select("*")
      .eq("vapi_call_id", vapiCallId)
      .maybeSingle();

    if (!callRow) {
      return NextResponse.json({ ok: true, ignored: "Call not tracked in DB" });
    }

    const twilioClient = () =>
      twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);

    // 상대방 회선을 끊는다. 본인이 직접 통화 중일 때는 AI 회선이 끝나도 통화를 이어 가게 둔다.
    const hangUpOthers = async () => {
      if (callRow.is_taken_over) return;
      await hangUp(twilioClient(), [callRow.customer_call_sid, callRow.user_participant_sid]);
    };

    // AI가 먼저 끊으면 상대방이 빈 회의방에 남으므로, 통화 보고서를 기다리지 않고 바로 정리한다.
    if (type === "status-update" && message.status === "ended") {
      await hangUpOthers();
      return NextResponse.json({ ok: true });
    }

    // summary_ko, translation_ko 칸에는 통화를 부탁한 사람의 언어로 저장한다.
    const lang = callLang(callRow);

    if (type === "transcript" && String(message.transcript ?? "").trim()) {
      const saidGoodbye =
        message.role === "assistant" && message.transcriptType === "final" && isGoodbye(message.transcript);
      if (saidGoodbye && !callRow.is_taken_over) {
        const at = new Date().toISOString();
        if (await markGoodbye(supabase, callRow, at)) {
          after(() => hangUpIfQuiet(supabase, twilioClient, callRow.id, at));
        }
      } else if (callRow.profile_snapshot?.goodbye_at) {
        // 말이 아직 끝나지 않았어도(partial) 누가 입을 열면 끊지 않는다.
        await markGoodbye(supabase, callRow, null);
      }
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
        const translationKo = await translateLine(transcriptEn, lang);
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
        ? await summarizeCall(fullTranscript, clientName, lang)
        : callRow.summary_ko || lang.text.server.noTranscript;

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

      await hangUpOthers();
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Webhook error";
    return NextResponse.json({ ok: false, error: errorMsg }, { status: 500 });
  }
}
