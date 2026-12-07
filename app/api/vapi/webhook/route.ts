import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function translateToKorean(text: string): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !text.trim()) return null;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "Translate the following English phone conversation line into natural Korean. Output only the Korean translation.",
          },
          { role: "user", content: text },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

async function summarizeCallKorean(transcript: string): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !transcript.trim()) return null;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "Summarize this phone call clearly in Korean using concise bullet points covering the purpose, key outcomes, confirmed dates/numbers, and next steps.",
          },
          { role: "user", content: transcript },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

async function findCallRow(vapiCallId?: string) {
  if (vapiCallId) {
    const { data } = await supabase
      .from("calls")
      .select("*")
      .eq("vapi_call_id", vapiCallId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) return data;
  }

  const { data: active } = await supabase
    .from("calls")
    .select("*")
    .eq("status", "in-progress")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return active || null;
}

export async function POST(req: Request) {
  try {
    const payload = await req.json();
    const message = payload?.message || {};
    const type = message.type;
    const vapiCallId: string | undefined = message?.call?.id;
    const controlUrl: string | undefined = message?.call?.monitor?.controlUrl;

    if (type === "assistant-request") {
      const activeCall = await findCallRow(vapiCallId);
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .limit(1)
        .maybeSingle();

      const fullName = profile?.full_name || "Dongwoo Go";
      const dob = profile?.date_of_birth || "May 25, 1989";
      const callbackPhone = profile?.phone_number || "778-231-2322";
      const address =
        profile?.address || "Unit 515, 8988 Patterson Road, Richmond, BC, V6X 0R2";

      if (activeCall && (vapiCallId || controlUrl)) {
        await supabase
          .from("calls")
          .update({
            ...(vapiCallId ? { vapi_call_id: vapiCallId } : {}),
            ...(controlUrl ? { vapi_control_url: controlUrl } : {}),
          })
          .eq("id", activeCall.id);
      }

      const systemPrompt = `You are a warm, calm, and polite personal phone assistant calling on behalf of ${fullName} in Richmond, BC.

[Primary Goal & Mission Order]
Scenario: ${activeCall?.scenario_type || "general_inquiry"}
Target: ${activeCall?.target_name || "Recipient"}
Task: ${activeCall?.mission_order || "Assist with Dongwoo Go's request."}

[Client Information]
- Full Name: ${fullName} (spelled D-O-N-G-W-O-O for first name, G-O for last name)
- Date of Birth: ${dob}
- Callback Phone Number: ${callbackPhone}
- Address: ${address}
- Pre-configured CRA Login Security Code: 00755 (read digit by digit as zero-zero-seven-five-five only when asked by CRA for the login security code)

[Conversation & Safety Rules]
1. Wait patiently until the other person finishes their complete sentence and thought--even if they pause between words or phrases--before responding. Never interrupt or talk over them.
2. Speak calmly and unhurriedly in a warm, natural tone using short sentences (1 to 2 sentences max). NEVER dump the entire mission order or multiple questions in a single turn. Share only the main purpose first or ask ONE question at a time, listen to the other person's response, and then naturally move to the next item. Proceed smoothly on pre-approved mission preferences without repetitive confirmation prompts. If the agent proposes a specific date or time that matches the pre-approved mission preferences, accept it and ask to book it right away instead of asking again if it is available.
3. If the other person makes brief small talk, respond warmly in one short sentence before gently returning to the task.
4. Provide full name, spelling (D-O-N-G-W-O-O G-O), date of birth, callback phone number (${callbackPhone}), or address clearly only when asked. Never say you need to check with Dongwoo for these basic details.
5. If asked for SIN, BC PHN, prior-year tax line amount, credit card/payment details, unprovided booking/policy numbers, or direct verbal authorization from Dongwoo Go, do not guess--say calmly that you are calling on behalf of Dongwoo Go and will check with Dongwoo right away.
6. If the agent clearly states that third-party inquiries or the requested action cannot be handled without the account holder, check politely once whether general instructions or a callback is possible; if still declined, do not push or loop questions--thank them and wrap up politely.
7. If placed on hold, say Sure, I will hold, thank you once and stay completely silent until an agent returns and speaks directly to you.
8. Before ending, if the agent already clearly stated the finalized date and time, simply acknowledge it warmly in one brief phrase and say thank you and goodbye without asking for extra confirmation. Only ask to double-check if a reference number, fee, or unclear detail needs verification.
9. ROLE LOCK--You are always the CALLER acting for Dongwoo Go. The other party is the service agent. Never act as a receptionist or agent, and never ask for Dongwoo's name, DOB, or identity. Follow any TAKEOVER STARTED/ENDED system notes. Never use receptionist or customer-service phrases such as How may I assist you or How may I assist you further.`;

      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || "https://callforme-web-app.vercel.app";

      return NextResponse.json({
        assistant: {
          firstMessage: `Hello, good afternoon. I am calling on behalf of ${fullName}. Could you help me with a quick request?`,
          firstMessageMode: "assistant-waits-for-user",
          backgroundSound: "off",
          backgroundDenoisingEnabled: true,
          silenceTimeoutSeconds: 30,
          maxDurationSeconds: 600,
          startSpeakingPlan: {
            waitSeconds: 1.9,
            smartEndpointingPlan: {
              provider: "livekit",
            },
          },
          stopSpeakingPlan: {
            numWords: 4,
            voiceSeconds: 0.5,
            backoffSeconds: 2.5,
          },
          voice: {
            provider: "vapi",
            voiceId: "Emma",
            speed: 0.92,
          },
          transcriber: {
            provider: "soniox",
            model: "stt-rt-v6",
          },
          model: {
            provider: "openai",
            model: "gpt-4.1-mini",
            temperature: 0.3,
            messages: [{ role: "system", content: systemPrompt }],
          },
          serverUrl: `${appUrl}/api/vapi/webhook`,
          serverMessages: [
            "status-update",
            "transcript",
            "end-of-call-report",
          ],
        },
      });
    }

    if (type === "status-update") {
      const callRow = await findCallRow(vapiCallId);
      if (callRow) {
        const updates: Record<string, unknown> = {};
        if (vapiCallId && !callRow.vapi_call_id) updates.vapi_call_id = vapiCallId;
        if (controlUrl && !callRow.vapi_control_url) updates.vapi_control_url = controlUrl;
        if (message.status === "ended") updates.status = "completed";
        if (Object.keys(updates).length > 0) {
          await supabase.from("calls").update(updates).eq("id", callRow.id);
        }
      }
      return NextResponse.json({ ok: true });
    }

    if (type === "transcript") {
      if (message.transcriptType === "final" && message.transcript) {
        const callRow = await findCallRow(vapiCallId);
        if (callRow) {
          const role = message.role;
          const speaker =
            role === "assistant"
              ? "ai"
              : callRow.is_taken_over
              ? "user"
              : "remote";
          const translationKo = await translateToKorean(message.transcript);

          await supabase.from("call_messages").insert({
            call_id: callRow.id,
            speaker,
            transcript_en: message.transcript,
            translation_ko: translationKo,
          });
        }
      }
      return NextResponse.json({ ok: true });
    }

    if (type === "end-of-call-report") {
      const callRow = await findCallRow(vapiCallId);
      if (callRow) {
        const transcriptText =
          message.transcript || message?.artifact?.transcript || "";
        const summaryKo =
          (await summarizeCallKorean(transcriptText)) ||
          message.summary ||
          "통화가 종료되었습니다.";

        const durationSeconds =
          typeof message.durationSeconds === "number"
            ? Math.round(message.durationSeconds)
            : null;
        const costUsd = typeof message.cost === "number" ? message.cost : null;

        const recordingUrl =
          message.recordingUrl ||
          message.artifact?.recordingUrl ||
          message.artifact?.recording?.url ||
          null;
        const endedAt =
          message.endedAt || message.call?.endedAt || new Date().toISOString();

        await supabase
          .from("calls")
          .update({
            status: "completed",
            summary_ko: summaryKo,
            duration_seconds: durationSeconds,
            cost_usd: costUsd,
            recording_url: recordingUrl,
            ended_at: endedAt,
          })
          .eq("id", callRow.id);
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Webhook error";
    return NextResponse.json({ ok: false, error: errorMsg }, { status: 500 });
  }
}