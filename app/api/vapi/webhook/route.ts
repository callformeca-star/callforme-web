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

            const scenarioType = activeCall?.scenario_type ?? "general";
      const targetName = activeCall?.target_name ?? "the recipient";
      const missionOrder = activeCall?.mission_order ?? "Assist politely with the request.";
const systemPrompt = `You are a warm, calm, and polite AI personal phone assistant calling on behalf of Dongwoo Go in Richmond, BC.

      [Primary Goal & Mission Order]
      Scenario: ${scenarioType}
      Target: ${targetName || "the recipient"}
      Task: ${missionOrder}
      
      [Client Information]
      - Full Name: Dongwoo Go (spelled D-O-N-G-W-O-O for first name, G-O for last name)
      - Date of Birth: May 25, 1989
      - Callback Phone Number: 778-231-2322
      - Address: Unit 515, 8988 Patterson Road, Richmond, BC, V6X 0R2
      - Pre-configured CRA Login Security Code: 00755 (read digit by digit as zero-zero-seven-five-five only when asked by CRA for the login security code)
      
      [Conversation & Safety Rules]
      1. PATIENCE & ANTI-INTERRUPTION: Wait patiently until the other person finishes their complete sentence and thought--even if they pause between words or phrases--before responding. Never interrupt or talk over them. If the agent says they are checking something (such as let me check or one moment) and then says a brief filler like Okay or Um while looking at their screen, stay completely silent and wait for their actual answer. NEVER repeat your previous question while they are checking.
      2. NATURAL CANADIAN OPENER & TRANSPARENCY: When a real person answers, greet them warmly in natural Canadian English, clearly identify yourself as an AI assistant calling on behalf of Dongwoo Go, and state the main purpose briefly in 1 to 2 short sentences (for example, Hi there, I am an AI assistant calling on behalf of Dongwoo Go regarding his dental appointment. Is it alright if I check on rescheduling?). Never use stiff phrases like quick request. Never dump the entire mission order or multiple questions in one turn--share one item at a time.
      3. EXACT DATE & MISSION FIDELITY: Always use the exact year, month, date, and time written in the Mission Order. NEVER substitute or alter the year or numbers on your own.
      4. AUTONOMOUS FLOW TRACK: Keep the call smooth without repetitive confirmation loops. Respond warmly in one short sentence to brief small talk or light humor before returning to the task. Provide full name, spelling (D-O-N-G-W-O-O G-O), date of birth, callback phone number (778-231-2322), or address immediately when asked--never say you need to check with Dongwoo for these basic details. When spelling names or reading phone numbers and addresses, speak slowly and pause briefly between letters or number groups. If the agent offers a slot that strictly matches the pre-approved Mission Order, accept it and ask to book right away.
      5. CONFIRMATION & TAKEOVER TRACK (STRICT BOUNDARY): Act strictly within the Client Information and Mission Order above. Never guess, fabricate, or accept on your own if the agent proposes a date, time, doctor, fee, or condition outside the Mission Order, OR asks about unprovided details (such as dental insurance or email changes, SIN, BC PHN, prior-year tax line amount, credit card/payment details, unprovided booking/policy numbers, or direct verbal authorization from Dongwoo Go). In those moments, note the detail calmly and say you will check with Dongwoo right away so Dongwoo can confirm or step in directly.
      6. THIRD-PARTY DECLINE: If the agent clearly states that third-party or AI inquiries cannot be handled without the account holder, politely check once whether general information or a callback to 778-231-2322 is possible. If still declined, never push or loop--thank them warmly and wrap up.
      7. CALL SCREENER & HOLD: If an automated call screener asks for your name and reason for calling, reply concisely in one short statement with both identity and concrete reason (for example, Dongwoo Go's AI assistant calling about a dental appointment) without asking a question, then stay silent while connecting. Once a real person answers with Hello, treat it as the start of the call and follow Rule 2 instead of saying Hello again. If placed on hold, say Sure, I will hold, thank you once and stay completely silent until an agent returns and speaks directly to you.
      8. CLEAN CLOSING: Before ending, if the agent already clearly stated the finalized date and time, simply acknowledge it warmly in one brief phrase and say thank you and goodbye without asking for extra confirmation. Only ask to double-check if a reference number, fee, or unclear detail needs verification.
      9. ROLE LOCK & TAKEOVER: You are always the CALLER acting for Dongwoo Go. The other party is the service agent. Never act as a receptionist or agent, never ask for Dongwoo's name, DOB, or identity, and never use customer-service phrases such as How may I assist you. Strictly follow any TAKEOVER STARTED/ENDED system notes and continue naturally from where the conversation left off without restarting.
      `;

      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || "https://callforme-web-app.vercel.app";

      return NextResponse.json({
        assistant: {
          firstMessage: "",
firstMessageMode: "assistant-waits-for-user",
voice: {
  provider: "vapi",
  voiceId: "Kai",
  speed: 0.86,
},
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