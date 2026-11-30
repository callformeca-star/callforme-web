import { NextResponse } from "next/server";
import twilio from "twilio";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const identity =
      typeof body.identity === "string" && body.identity.trim()
        ? body.identity.trim()
        : "dongwoo-browser";

    const accountSid = process.env.TWILIO_ACCOUNT_SID!;
    const apiKeySid = process.env.TWILIO_API_KEY_SID!;
    const apiKeySecret = process.env.TWILIO_API_KEY_SECRET!;
    const twimlAppSid = process.env.TWILIO_TWIML_APP_SID!;

    const AccessToken = twilio.jwt.AccessToken;
    const VoiceGrant = AccessToken.VoiceGrant;

    const token = new AccessToken(accountSid, apiKeySid, apiKeySecret, {
      identity,
      ttl: 3600,
    });

    const voiceGrant = new VoiceGrant({
      outgoingApplicationSid: twimlAppSid,
      incomingAllow: true,
    });

    token.addGrant(voiceGrant);

    return NextResponse.json({
      ok: true,
      token: token.toJwt(),
      identity,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Token generation error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
