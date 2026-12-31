"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { createClient } from "@supabase/supabase-js";
import { Device, Call } from "@twilio/voice-sdk";
import CallSteps from "./components/CallSteps";
import FeedbackCard from "./components/FeedbackCard";
import InstallCard from "./components/InstallCard";
import LangPicker from "./components/LangPicker";
import MissionHelper from "./components/MissionHelper";
import ScenarioIcon from "./components/ScenarioIcon";
import ShareButton from "./components/ShareButton";
import { LANG_HEADER } from "./lang";
import { useLang } from "./lang/client";
import { addHintLine, dropEmptyLines, getScenario, listScenarios, type MissionHint } from "./lib/missionHints";
import { readAdminKey } from "./lib/feedback";
import { linkFor, readSource, recordVisit } from "./lib/source";
import { spellingFromName } from "./lib/spelling";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface CallRecord {
  id: string;
  vapi_call_id: string | null;
  conference_name: string | null;
  scenario_type: string | null;
  target_name: string | null;
  target_phone: string;
  mission_order: string;
  status: string;
  is_taken_over?: boolean;
  summary_ko: string | null;
  duration_seconds: number | null;
  created_at: string;
}

interface CallMessage {
  id: string;
  call_id: string;
  speaker: "ai" | "remote" | "user";
  transcript_en: string;
  translation_ko: string | null;
  created_at: string;
}

interface TesterProfile {
  full_name: string;
  first_name_spelling: string;
  last_name_spelling: string;
  date_of_birth: string;
  phone_number: string;
  address: string;
}

const EMPTY_PROFILE: TesterProfile = {
  full_name: "",
  first_name_spelling: "",
  last_name_spelling: "",
  date_of_birth: "",
  phone_number: "",
  address: "",
};

const TESTER_KEY_STORAGE = "callforme_tester_key";

function getOrCreateTesterKey(): string {
  try {
    const existing = window.localStorage.getItem(TESTER_KEY_STORAGE)?.trim();
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.localStorage.setItem(TESTER_KEY_STORAGE, created);
    return created;
  } catch {
    // 저장소가 막힌 브라우저에서는 이번 접속 동안만 유지되는 키를 쓴다.
    return crypto.randomUUID();
  }
}

function toProfile(raw: Partial<Record<keyof TesterProfile, string | null>>): TesterProfile {
  return {
    full_name: raw.full_name ?? "",
    first_name_spelling: raw.first_name_spelling ?? "",
    last_name_spelling: raw.last_name_spelling ?? "",
    date_of_birth: raw.date_of_birth ?? "",
    phone_number: raw.phone_number ?? "",
    address: raw.address ?? "",
  };
}

// 페이스북·카카오톡 안에서 열린 창은 마이크가 막혀 있는 경우가 많다.
const isInAppBrowser = () => /FBAN|FBAV|FB_IAB|Instagram|KAKAOTALK/i.test(navigator.userAgent);
const noSubscribe = () => () => {};

export default function HomePage() {
  const lang = useLang();
  const t = lang.text;
  const jsonHeaders = { "Content-Type": "application/json", [LANG_HEADER]: lang.code };
  const inApp = useSyncExternalStore(noSubscribe, isInAppBrowser, () => false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [scenarioType, setScenarioType] = useState("medical_booking");
  const [targetName, setTargetName] = useState("");
  const [targetPhone, setTargetPhone] = useState("");
  const [missionOrder, setMissionOrder] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [takeoverLoading, setTakeoverLoading] = useState(false);
  // 발신 양식의 오류와 통화 중 오류는 보이는 자리가 달라 따로 둔다.
  const [formError, setFormError] = useState("");
  const [formNotice, setFormNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [statusNotice, setStatusNotice] = useState("");

  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CallMessage[]>([]);
  const [isTakenOver, setIsTakenOver] = useState(false);
  const [browserJoined, setBrowserJoined] = useState(false);
  const [endingCall, setEndingCall] = useState(false);

  const [testerKey, setTesterKey] = useState("");
  const [savedProfile, setSavedProfile] = useState<TesterProfile | null>(null);
  const [profileForm, setProfileForm] = useState<TesterProfile>(EMPTY_PROFILE);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");

  const deviceRef = useRef<Device | null>(null);
  const activeConnectionRef = useRef<Call | null>(null);
  const missionRef = useRef<HTMLTextAreaElement | null>(null);
  const captionsRef = useRef<HTMLDivElement | null>(null);

  async function loadProfile() {
    if (!testerKey) return;
    setProfileError("");
    try {
      const res = await fetch(`/api/profile?testerKey=${encodeURIComponent(testerKey)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setProfileError(t.profile.loadFailed);
        return;
      }
      if (json.profile?.full_name) {
        const loaded = toProfile(json.profile);
        setSavedProfile(loaded);
        setProfileForm(loaded);
      } else {
        setProfileEditing(true);
      }
      setProfileLoaded(true);
    } catch {
      setProfileError(t.profile.loadFailed);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!testerKey) return;
    setProfileError("");
    if (!/^[A-Za-z][A-Za-z\s.'-]*$/.test(profileForm.full_name.trim())) {
      setProfileError(t.profile.needEnglish);
      return;
    }
    setProfileSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ testerKey, ...profileForm }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.profile) {
        setProfileError(json.error || t.profile.saveFailed);
        return;
      }
      const saved = toProfile(json.profile);
      setSavedProfile(saved);
      setProfileForm(saved);
      setProfileEditing(false);
      setFormError("");
    } catch {
      setProfileError(t.networkError);
    } finally {
      setProfileSaving(false);
    }
  }

  async function loadCalls() {
    if (!testerKey) return;
    try {
      const res = await fetch(`/api/calls?testerKey=${encodeURIComponent(testerKey)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (json.ok && Array.isArray(json.calls) && json.calls.length > 0) {
        setCalls(json.calls);
        setSelectedCallId((prev) => prev ?? json.calls[0].id);
      }
    } catch {
      // ignore fetch error
    }
  }

  async function loadMessages(callId: string) {
    if (!testerKey) return;
    try {
      const res = await fetch(
        `/api/calls?testerKey=${encodeURIComponent(testerKey)}&callId=${callId}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (json.ok && Array.isArray(json.messages)) {
        setMessages(json.messages as CallMessage[]);
      }
    } catch {
      // ignore fetch error
    }
  }

  async function joinBrowserConference(callId: string) {
    try {
      const tokenRes = await fetch("/api/twilio/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identity: "dongwoo-browser" }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.ok || !tokenData.token) {
        setErrorMsg(tokenData.error || t.call.tokenFailed);
        return;
      }

      if (activeConnectionRef.current) {
        activeConnectionRef.current.disconnect();
        activeConnectionRef.current = null;
      }

      if (!deviceRef.current) {
        const device = new Device(tokenData.token, {
          codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU],
        });
        await device.register();
        deviceRef.current = device;
      } else {
        deviceRef.current.updateToken(tokenData.token);
      }

      const connection = await deviceRef.current.connect({
        params: { callId },
      });

      connection.on("accept", () => {
        setBrowserJoined(true);
        setStatusNotice(t.call.connected);
      });

      connection.on("disconnect", () => {
        setBrowserJoined(false);
        activeConnectionRef.current = null;
      });

      activeConnectionRef.current = connection;
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.call.voiceFailed);
    }
  }

  useEffect(() => {
    setTesterKey(getOrCreateTesterKey());
  }, []);

  useEffect(() => {
    if (!testerKey) return;
    // 운영자 본인의 방문은 세지 않는다.
    if (!readAdminKey()) recordVisit(testerKey);
    loadProfile();
    loadCalls();

    const callsChannel = supabase
      .channel("calls-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calls" },
        () => {
          loadCalls();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(callsChannel);
    };
  }, [testerKey]);

  useEffect(() => {
    if (!selectedCallId) return;
    const currentCallId = selectedCallId;

    loadMessages(currentCallId);

    const found = calls.find((c) => c.id === currentCallId);
    setIsTakenOver(Boolean(found?.is_taken_over));

    const msgChannel = supabase
      .channel("messages-" + currentCallId)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "call_messages",
          filter: "call_id=eq." + currentCallId,
        },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as CallMessage]);
        }
      )
      .subscribe();

    const timer = setInterval(() => {
      loadMessages(currentCallId);
      loadCalls();
    }, 3000);

    return () => {
      clearInterval(timer);
      supabase.removeChannel(msgChannel);
    };
  }, [selectedCallId, calls]);

  const scenario = getScenario(lang, scenarioType);

  function handlePickHint(hint: MissionHint) {
    const next = addHintLine(missionOrder, hint);
    // 누른 그 순간에 입력창을 선택해야 아이폰에서도 키보드가 바로 올라온다.
    flushSync(() => setMissionOrder(next.text));
    const box = missionRef.current;
    if (!box) return;
    box.focus();
    box.setSelectionRange(next.caret, next.caret);
  }

  // 지난 통화의 내용으로 양식을 채운다. "이번 주 금요일" 같은 말은 지금 기준으로 뜻이 달라지므로
  // 바로 걸지 않고 본인이 날짜를 확인한 뒤 걸게 한다.
  function handleRepeatCall(call: CallRecord) {
    const draft = dropEmptyLines(missionOrder, scenario);
    if (
      draft &&
      draft !== call.mission_order &&
      !window.confirm(t.form.replaceDraft)
    ) {
      return;
    }
    flushSync(() => {
      setScenarioType(getScenario(lang, call.scenario_type).id);
      setTargetName(call.target_name ?? "");
      setTargetPhone(call.target_phone);
      setMissionOrder(call.mission_order);
      setFormError("");
      setFormNotice(t.form.repeated);
    });
    const box = missionRef.current;
    if (!box) return;
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: "center" });
  }

  // 새 자막이 오면 마지막 줄이 보이게 한다.
  useEffect(() => {
    const box = captionsRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [selectedCallId, messages.length]);

  async function handleStartCall(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setErrorMsg("");
    setStatusNotice("");
    setIsTakenOver(false);

    const mission = dropEmptyLines(missionOrder, scenario);
    if (!targetPhone.trim() || !mission) {
      setFormError(t.form.needInput);
      return;
    }

    // 프로필 없이 발신하면 서버가 기본 프로필(다른 사람 정보)로 통화하므로 막는다.
    if (!testerKey || !savedProfile) {
      setFormError(t.form.needProfile);
      return;
    }
    if (profileEditing) {
      setFormError(t.form.finishProfile);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/call/start", {
        method: "POST",
        headers: {
          ...jsonHeaders,
          // 운영자가 /admin에 로그인한 브라우저에서는 하루 한도를 적용하지 않는다.
          ...(readAdminKey() && { "x-admin-key": readAdminKey() }),
        },
        body: JSON.stringify({
          testerKey,
          scenarioType,
          targetName: targetName.trim(),
          targetPhone: targetPhone.trim(),
          missionOrder: mission,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormError(data.error || t.form.startFailed);
      } else {
        setMissionOrder("");
        setFormNotice("");
        const newCallId = data.call?.id;
        if (newCallId) {
          setSelectedCallId(newCallId);
          await joinBrowserConference(newCallId);
        }
        await loadCalls();
      }
    } catch {
      setFormError(t.networkError);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleTakeover() {
    if (!selectedCallId) return;
    setErrorMsg("");
    setTakeoverLoading(true);
    try {
      if (!browserJoined) {
        await joinBrowserConference(selectedCallId);
      }

      const res = await fetch("/api/call/takeover", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ callId: selectedCallId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || t.call.switchFailed);
      } else {
        const nextState = Boolean(data.isTakenOver);
        setIsTakenOver(nextState);
        setStatusNotice(
          nextState
            ? t.call.tookOver
            : t.call.gaveBack
        );
      }
    } catch {
      setErrorMsg(t.call.switchError);
    } finally {
      setTakeoverLoading(false);
    }
  }

  const selectedCall = calls.find((c) => c.id === selectedCallId) ?? null;

  // AI가 "본인에게 확인하겠다"고 말한 직후에는 본인이 개입해야 통화가 이어진다.
  const lastAiMessage = [...messages].reverse().find((m) => m.speaker === "ai");
  const needsMe =
    selectedCall?.status === "in-progress" &&
    !isTakenOver &&
    /check with|see if .+ can join|is that needed/i.test(lastAiMessage?.transcript_en ?? "");

  async function handleEndCall() {
    if (!selectedCallId) return;
    setEndingCall(true);
    setErrorMsg("");
    setStatusNotice("");
    try {
      const res = await fetch("/api/call/end", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ callId: selectedCallId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || t.call.endFailed);
      } else {
        if (activeConnectionRef.current) {
          activeConnectionRef.current.disconnect();
          activeConnectionRef.current = null;
        }
        setIsTakenOver(false);
        setStatusNotice(t.call.ended);
        await loadCalls();
      }
    } catch {
      setErrorMsg(t.networkError);
    } finally {
      setEndingCall(false);
    }
  }

  function renderSpeakerLabel(speaker: CallMessage["speaker"]) {
    if (speaker === "ai") return t.call.ai;
    if (speaker === "user") return savedProfile ? t.call.meNamed(savedProfile.full_name) : t.call.me;
    return t.call.remote;
  }

  function duration(seconds: number) {
    return t.call.duration(Math.floor(seconds / 60), Math.round(seconds % 60));
  }

  const inProgress = selectedCall?.status === "in-progress";
  // 대화가 오간 뒤 끝난 통화에서만 친구에게 보내기를 권한다.
  const talked =
    Boolean(selectedCall?.summary_ko) &&
    !inProgress &&
    messages.some((m) => m.call_id === selectedCallId && m.speaker === "remote");
  const callStep = inProgress
    ? messages.some((m) => m.call_id === selectedCallId)
      ? 1
      : 0
    : selectedCall?.summary_ko
      ? 4
      : 3;

  return (
    <main className="min-h-screen pb-16">
      <div className="bg-sun-200 pb-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <header className="flex items-center justify-between gap-3 py-4">
            <p className="flex shrink-0 items-center gap-2 whitespace-nowrap text-lg font-extrabold tracking-tight">
              <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
                <path
                  d="M6 3h20a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4H15l-7 6v-6H6a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z"
                  fill="var(--color-coral)"
                />
                <path d="M10 11v5M16 8.5v10M22 11v5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
              CallForMe
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2 text-sm font-semibold">
              {browserJoined && (
                <span className="rounded-full bg-leaf px-3 py-1 text-white">{t.hero.soundOn}</span>
              )}
              <span className="rounded-full bg-white px-3 py-1">
                {savedProfile ? t.hero.callingAs(savedProfile.full_name) : t.hero.needProfile}
              </span>
              <LangPicker />
            </div>
          </header>
          <h1 className="pt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {t.hero.title1}
            <br className="sm:hidden" /> {t.hero.title2}
          </h1>
          <p className="mt-2 max-w-2xl">
            {t.hero.lead}
          </p>
          {inApp && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 text-sm">
              <p className="min-w-52 flex-1">
                <b>{t.hero.inAppTitle}</b> {t.hero.inAppBody}
              </p>
              <button
                type="button"
                className="btn-quiet"
                onClick={() =>
                  navigator.clipboard
                    ?.writeText(linkFor(window.location.origin, readSource(), lang))
                    .then(() => setLinkCopied(true), () => setLinkCopied(false))
                }
              >
                {linkCopied ? t.hero.copied : t.hero.copyLink}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto -mt-16 grid max-w-6xl grid-cols-1 gap-5 px-4 sm:px-6 lg:grid-cols-12">
        <section className="space-y-5 lg:col-span-5">
          <div className="card">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold">{t.profile.title}</h2>
                {savedProfile && !profileEditing && (
                  <p className="text-sm text-soft">
                    {[savedProfile.full_name, savedProfile.phone_number].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              {savedProfile && !profileEditing && (
                <button type="button" onClick={() => setProfileEditing(true)} className="btn-quiet">
                  {t.profile.edit}
                </button>
              )}
            </div>

            {!profileLoaded && !profileError && (
              <p className="mt-2 text-sm text-soft">{t.profile.loading}</p>
            )}

            {profileLoaded && profileEditing && (
              <form onSubmit={handleSaveProfile} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <p className="text-sm text-soft sm:col-span-2">
                  {t.profile.guide}
                </p>
                <div className="sm:col-span-2">
                  <label htmlFor="profile-full_name" className="field-label">
                    {t.profile.fullName}
                  </label>
                  <input
                    id="profile-full_name"
                    type="text"
                    value={profileForm.full_name}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, full_name: e.target.value, ...spellingFromName(e.target.value) })
                    }
                    placeholder={t.profile.fullNameExample}
                    className="field"
                  />
                </div>
                <div>
                  <label htmlFor="profile-first_name_spelling" className="field-label">
                    {t.profile.firstSpelling}
                  </label>
                  <input
                    id="profile-first_name_spelling"
                    type="text"
                    value={profileForm.first_name_spelling}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, first_name_spelling: e.target.value })
                    }
                    placeholder={t.profile.firstSpellingExample}
                    className="field"
                  />
                </div>
                <div>
                  <label htmlFor="profile-last_name_spelling" className="field-label">
                    {t.profile.lastSpelling}
                  </label>
                  <input
                    id="profile-last_name_spelling"
                    type="text"
                    value={profileForm.last_name_spelling}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, last_name_spelling: e.target.value })
                    }
                    placeholder={t.profile.lastSpellingExample}
                    className="field"
                  />
                </div>
                <div>
                  <label htmlFor="profile-date_of_birth" className="field-label">
                    {t.profile.birth}
                  </label>
                  <input
                    id="profile-date_of_birth"
                    type="text"
                    value={profileForm.date_of_birth}
                    onChange={(e) => setProfileForm({ ...profileForm, date_of_birth: e.target.value })}
                    placeholder={t.profile.birthExample}
                    className="field"
                  />
                </div>
                <div>
                  <label htmlFor="profile-phone_number" className="field-label">
                    {t.profile.phone}
                  </label>
                  <input
                    id="profile-phone_number"
                    type="text"
                    inputMode="tel"
                    value={profileForm.phone_number}
                    onChange={(e) => setProfileForm({ ...profileForm, phone_number: e.target.value })}
                    placeholder={t.profile.phoneExample}
                    className="field"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="profile-address" className="field-label">
                    {t.profile.address}
                  </label>
                  <input
                    id="profile-address"
                    type="text"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                    placeholder={t.profile.addressExample}
                    className="field"
                  />
                </div>
                <div className="flex gap-2 sm:col-span-2">
                  <button type="submit" disabled={profileSaving} className="btn-main flex-1">
                    {profileSaving ? t.profile.saving : t.profile.save}
                  </button>
                  {savedProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileForm(savedProfile);
                        setProfileEditing(false);
                        setProfileError("");
                      }}
                      className="btn-quiet"
                    >
                      {t.profile.cancel}
                    </button>
                  )}
                </div>
              </form>
            )}

            {profileError && (
              <p role="alert" className="mt-3 rounded-xl bg-berry-soft p-3 text-sm text-berry-deep">
                {profileError}
              </p>
            )}
          </div>

          <form onSubmit={handleStartCall} className="card space-y-5">
            <fieldset>
              <legend className="mb-3 text-lg font-bold">{t.form.scenario}</legend>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {listScenarios(lang).map((item) => (
                  <label
                    key={item.id}
                    className={
                      "flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border-2 px-1 py-3 text-center text-sm font-semibold transition " +
                      "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-coral " +
                      (item.id === scenarioType
                        ? "border-coral bg-coral-soft text-coral-deep"
                        : "border-line hover:border-sun-400")
                    }
                  >
                    <input
                      type="radio"
                      name="scenario"
                      value={item.id}
                      checked={item.id === scenarioType}
                      onChange={() => setScenarioType(item.id)}
                      className="sr-only"
                    />
                    <ScenarioIcon id={item.id} className="size-6" />
                    {item.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="target-name" className="field-label">
                  {t.form.where}
                </label>
                <input
                  id="target-name"
                  type="text"
                  value={targetName}
                  onChange={(e) => setTargetName(e.target.value)}
                  placeholder={t.form.whereExample}
                  className="field"
                />
              </div>
              <div>
                <label htmlFor="target-phone" className="field-label">
                  {t.form.phone}
                </label>
                <input
                  id="target-phone"
                  type="text"
                  inputMode="tel"
                  value={targetPhone}
                  onChange={(e) => setTargetPhone(e.target.value)}
                  placeholder={t.form.phoneExample}
                  className="field"
                />
              </div>
            </div>

            <div>
              <label htmlFor="mission" className="field-label">
                {t.form.mission}
              </label>
              {formNotice && (
                <p role="status" className="mb-2 rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-deep">
                  {formNotice}
                </p>
              )}
              <textarea
                id="mission"
                ref={missionRef}
                rows={6}
                value={missionOrder}
                onChange={(e) => setMissionOrder(e.target.value)}
                placeholder={scenario.placeholder}
                className="field block leading-relaxed"
              />
              <MissionHelper scenario={scenario} text={missionOrder} onPick={handlePickHint} />
            </div>

            {formError && (
              <p role="alert" className="rounded-xl bg-berry-soft p-3 text-sm text-berry-deep">
                {formError}
              </p>
            )}

            <button type="submit" disabled={submitting} className="btn-main w-full text-lg">
              {submitting
                ? t.form.calling
                : targetName.trim()
                  ? t.form.callTo(targetName.trim())
                  : t.form.call}
            </button>
            <p className="text-sm text-soft">
              {t.form.notice}
            </p>
          </form>
        </section>

        <section className={"space-y-5 lg:order-none lg:col-span-7 " + (inProgress ? "order-first" : "")}>
          <div className="card space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold">
                  {selectedCall ? selectedCall.target_name || selectedCall.target_phone : t.call.title}
                </h2>
                {selectedCall && (
                  <p className="text-sm text-soft">
                    {t.call.to(selectedCall.target_phone)}
                    {selectedCall.duration_seconds != null &&
                      ` · ${duration(selectedCall.duration_seconds)}`}
                  </p>
                )}
              </div>
              {selectedCall && (
                <button
                  type="button"
                  disabled={endingCall}
                  onClick={handleEndCall}
                  className={
                    "rounded-xl px-4 py-2 text-sm font-bold transition disabled:opacity-55 " +
                    (inProgress || browserJoined
                      ? "bg-berry text-white hover:bg-berry-deep"
                      : "border border-line bg-white text-soft hover:bg-berry-soft")
                  }
                >
                  {endingCall ? t.call.ending : t.call.end}
                </button>
              )}
            </div>

            {selectedCall && <CallSteps current={callStep} />}

            {needsMe && (
              <div role="alert" className="rounded-2xl border-2 border-coral bg-coral-soft p-4 font-bold text-coral-deep">
                {t.call.needsMe}
              </div>
            )}

            {errorMsg && (
              <p role="alert" className="rounded-xl bg-berry-soft p-3 text-sm text-berry-deep">
                {errorMsg}
              </p>
            )}

            {statusNotice && (
              <p role="status" className="rounded-xl bg-leaf-soft p-3 text-sm text-leaf-deep">
                {statusNotice}
              </p>
            )}

            <div
              ref={captionsRef}
              className="h-64 space-y-3 sm:h-96 overflow-y-auto rounded-2xl bg-page p-3 sm:p-4"
            >
              {messages.length === 0 ? (
                <p className="flex h-full items-center justify-center px-6 text-center text-soft">
                  {inProgress
                    ? t.call.ringing
                    : selectedCall
                      ? t.call.noTalk
                      : t.call.empty}
                </p>
              ) : (
                messages.map((m) => {
                  const mine = m.speaker !== "remote";
                  return (
                    <div key={m.id} className={"flex flex-col " + (mine ? "items-end" : "items-start")}>
                      <p className="mb-1 px-1 text-xs font-semibold text-soft">
                        {renderSpeakerLabel(m.speaker)}
                      </p>
                      <div
                        className={
                          "max-w-[85%] rounded-2xl px-4 py-2.5 " +
                          (m.speaker === "ai"
                            ? "rounded-tr-md bg-sun-200"
                            : m.speaker === "user"
                              ? "rounded-tr-md bg-leaf text-white"
                              : "rounded-tl-md border border-line bg-white")
                        }
                      >
                        <p>{m.translation_ko || m.transcript_en}</p>
                        {m.translation_ko && (
                          <p lang="en" className={"mt-1 text-sm " + (m.speaker === "user" ? "" : "text-soft")}>
                            {m.transcript_en}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {selectedCallId && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={takeoverLoading}
                  onClick={handleToggleTakeover}
                  className={
                    "min-w-52 flex-1 rounded-xl px-4 py-3 font-bold transition disabled:opacity-55 " +
                    (isTakenOver
                      ? "bg-sun-400 hover:bg-sun-500"
                      : inProgress || browserJoined
                        ? "bg-leaf text-white hover:bg-leaf-deep"
                        : "border border-line bg-white text-soft hover:bg-leaf-soft")
                  }
                >
                  {takeoverLoading
                    ? t.call.switching
                    : isTakenOver
                      ? t.call.handBack
                      : t.call.join}
                </button>
                <button
                  type="button"
                  onClick={() => joinBrowserConference(selectedCallId)}
                  className="btn-quiet"
                >
                  {browserJoined ? t.call.reconnect : t.call.listen}
                </button>
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="text-lg font-bold">{t.result.title}</h2>
            <p className="mt-2 whitespace-pre-line leading-relaxed">
              {selectedCall?.summary_ko || (
                <span className="text-soft">{t.result.empty}</span>
              )}
            </p>
            {talked && <ShareButton />}
          </div>

          <FeedbackCard callId={selectedCallId} testerKey={testerKey} />

          <div className="card">
            <h2 className="text-lg font-bold">{t.history.title}</h2>
            {calls.length === 0 ? (
              <p className="mt-2 text-soft">{t.history.empty}</p>
            ) : (
              <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto">
                {calls.map((c) => (
                  <li
                    key={c.id}
                    className={
                      "flex items-center gap-2 rounded-2xl border-2 pr-3 transition " +
                      (c.id === selectedCallId
                        ? "border-coral bg-coral-soft"
                        : "border-line hover:border-sun-400")
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCallId(c.id)}
                      aria-pressed={c.id === selectedCallId}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 text-left"
                    >
                      <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-sun-100 sm:grid">
                        <ScenarioIcon id={c.scenario_type ?? ""} className="size-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{c.target_name || c.target_phone}</span>
                        <span className="block truncate text-sm text-soft">{c.mission_order}</span>
                      </span>
                    </button>
                    {c.status === "in-progress" ? (
                      <span className="shrink-0 rounded-full bg-leaf-soft px-2.5 py-0.5 text-sm font-semibold text-leaf-deep">
                        {t.history.inProgress}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRepeatCall(c)}
                        aria-label={t.history.againTo(c.target_name || c.target_phone)}
                        className="btn-quiet shrink-0"
                      >
                        {t.history.again}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!inApp && <InstallCard />}
        </section>
      </div>
    </main>
  );
}
