"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Device, Call } from "@twilio/voice-sdk";
import FeedbackCard from "./components/FeedbackCard";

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

interface FeedbackRecord {
  id: string;
  call_id: string | null;
  tester_name: string;
  outcome: string;
  issue_tags: string[] | null;
  comment: string;
  created_at: string;
}

const ISSUE_TAGS = [
  { id: "TIMING_INTERRUPT", label: "TIMING_INTERRUPT(말 끊김·끼어들기)" },
  { id: "INFO_ACCURACY", label: "INFO_ACCURACY(이름·철자·날짜 오류)" },
  { id: "GUARDRAIL_ESCALATION", label: "GUARDRAIL_ESCALATION(본인 확인·개입 필요)" },
  { id: "STT_TTS_QUALITY", label: "STT_TTS_QUALITY(음성 인식·억양 지연)" },
  { id: "SCENARIO_FLOW", label: "SCENARIO_FLOW(대화 흐름·마무리 아쉬움)" },
];

const OUTCOMES = ["성공", "부분 성공", "실패"] as const;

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

function spellOut(word: string): string {
  return word.replace(/[^A-Za-z]/g, "").toUpperCase().split("").join("-");
}

// 마지막 단어를 성, 나머지를 이름으로 본다. 예: Minho Kim -> M-I-N-H-O / K-I-M
function spellingFromName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const first = parts.length > 1 ? parts.slice(0, -1) : parts;
  return {
    first_name_spelling: first.map(spellOut).filter(Boolean).join(" "),
    last_name_spelling: spellOut(last),
  };
}

export default function HomePage() {
  const [scenarioType, setScenarioType] = useState("medical_booking");
  const [targetName, setTargetName] = useState("");
  const [targetPhone, setTargetPhone] = useState("");
  const [missionOrder, setMissionOrder] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [takeoverLoading, setTakeoverLoading] = useState(false);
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

  async function loadProfile() {
    if (!testerKey) return;
    setProfileError("");
    try {
      const res = await fetch(`/api/profile?testerKey=${encodeURIComponent(testerKey)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setProfileError("프로필을 불러오지 못했습니다. 새로고침해 주세요.");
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
      setProfileError("프로필을 불러오지 못했습니다. 새로고침해 주세요.");
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!testerKey) return;
    setProfileError("");
    if (!/^[A-Za-z][A-Za-z\s.'-]*$/.test(profileForm.full_name.trim())) {
      setProfileError("성명은 영문으로 입력해 주세요. 예: Minho Kim");
      return;
    }
    setProfileSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testerKey, ...profileForm }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.profile) {
        setProfileError(json.error || "프로필 저장에 실패했습니다.");
        return;
      }
      const saved = toProfile(json.profile);
      setSavedProfile(saved);
      setProfileForm(saved);
      setProfileEditing(false);
      setErrorMsg("");
    } catch {
      setProfileError("네트워크 오류가 발생했습니다.");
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
        setErrorMsg(tokenData.error || "브라우저 음성 토큰 발급 실패");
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
        setStatusNotice("브라우저 마이크가 통화 룸에 연결되었습니다 (초기 음소거 상태).");
      });

      connection.on("disconnect", () => {
        setBrowserJoined(false);
        activeConnectionRef.current = null;
      });

      activeConnectionRef.current = connection;
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "브라우저 음성 연결 오류");
    }
  }

  useEffect(() => {
    setTesterKey(getOrCreateTesterKey());
  }, []);

  useEffect(() => {
    if (!testerKey) return;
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

  async function handleStartCall(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setStatusNotice("");
    setIsTakenOver(false);

    if (!targetPhone.trim() || !missionOrder.trim()) {
      setErrorMsg("수신 전화번호와 요청 내용을 입력해 주세요.");
      return;
    }

    // 프로필 없이 발신하면 서버가 기본 프로필(다른 사람 정보)로 통화하므로 막는다.
    if (!testerKey || !savedProfile) {
      setErrorMsg("먼저 내 프로필을 저장해 주세요. AI가 이 이름으로 전화합니다.");
      return;
    }
    if (profileEditing) {
      setErrorMsg("수정 중인 프로필을 저장하거나 취소한 뒤 발신해 주세요.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/call/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testerKey,
          scenarioType,
          targetName: targetName.trim(),
          targetPhone: targetPhone.trim(),
          missionOrder: missionOrder.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "발신 요청에 실패했습니다.");
      } else {
        setMissionOrder("");
        const newCallId = data.call?.id;
        if (newCallId) {
          setSelectedCallId(newCallId);
          await joinBrowserConference(newCallId);
        }
        await loadCalls();
      }
    } catch {
      setErrorMsg("네트워크 오류가 발생했습니다.");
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: selectedCallId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "전환 처리에 실패했습니다.");
      } else {
        const nextState = Boolean(data.isTakenOver);
        setIsTakenOver(nextState);
        setStatusNotice(
          nextState
            ? "브라우저 마이크가 켜지고 AI가 음소거되었습니다. 직접 말씀하세요."
            : "브라우저 마이크가 음소거되고 AI가 다시 대화를 이어받습니다."
        );
      }
    } catch {
      setErrorMsg("개입·복귀 전환 중 오류가 발생했습니다.");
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: selectedCallId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "통화 종료 처리에 실패했습니다.");
      } else {
        if (activeConnectionRef.current) {
          activeConnectionRef.current.disconnect();
          activeConnectionRef.current = null;
        }
        setIsTakenOver(false);
        setStatusNotice("통화가 종료되었습니다. AI 복귀 멘트 없이 마무리되었습니다.");
        await loadCalls();
      }
    } catch {
      setErrorMsg("네트워크 오류가 발생했습니다.");
    } finally {
      setEndingCall(false);
    }
  }
  function renderSpeakerLabel(speaker: CallMessage["speaker"]) {
    if (speaker === "ai") return "AI 비서";
    if (speaker === "user") return savedProfile ? `본인 (${savedProfile.full_name})` : "본인";
    return "상대방";
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">CallForMe 대시보드</h1>
            <p className="text-sm text-slate-400">
              3자 컨퍼런스 통화 · 실시간 영한 자막 · 브라우저 직접 개입 및 AI 복귀
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs px-3 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
              {browserJoined ? "브라우저 음성 연결됨" : "브라우저 음성 대기"}
            </span>
            <span
              className={
                "text-xs px-3 py-1 rounded-full border " +
                (savedProfile
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-300 border-amber-500/30")
              }
            >
              {savedProfile ? `${savedProfile.full_name} 프로필 연동됨` : "프로필 등록 필요"}
            </span>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="space-y-3 pb-4 border-b border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">내 프로필</h2>
                {savedProfile && !profileEditing && (
                  <button
                    type="button"
                    onClick={() => setProfileEditing(true)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium border border-slate-700"
                  >
                    수정
                  </button>
                )}
              </div>

              {!profileLoaded && !profileError && (
                <p className="text-xs text-slate-500">프로필을 불러오는 중...</p>
              )}

              {savedProfile && !profileEditing && (
                <p className="text-sm text-slate-300">
                  {[savedProfile.full_name, savedProfile.phone_number].filter(Boolean).join(" · ")}
                </p>
              )}

              {profileLoaded && profileEditing && (
                <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <p className="text-xs text-slate-400 sm:col-span-2">
                    AI가 이 정보로 본인을 대신해 통화합니다. SIN, PHN, 카드 번호는 입력하지 마세요.
                  </p>
                  <div className="sm:col-span-2">
                    <label htmlFor="profile-full_name" className="block text-xs text-slate-400 mb-1">
                      영문 성명 (이름 성 순서)
                    </label>
                    <input
                      id="profile-full_name"
                      type="text"
                      value={profileForm.full_name}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, full_name: e.target.value, ...spellingFromName(e.target.value) })
                      }
                      placeholder="예: Minho Kim"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-first_name_spelling" className="block text-xs text-slate-400 mb-1">
                      이름 철자 (자동)
                    </label>
                    <input
                      id="profile-first_name_spelling"
                      type="text"
                      value={profileForm.first_name_spelling}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, first_name_spelling: e.target.value })
                      }
                      placeholder="M-I-N-H-O"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-last_name_spelling" className="block text-xs text-slate-400 mb-1">
                      성 철자 (자동)
                    </label>
                    <input
                      id="profile-last_name_spelling"
                      type="text"
                      value={profileForm.last_name_spelling}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, last_name_spelling: e.target.value })
                      }
                      placeholder="K-I-M"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-date_of_birth" className="block text-xs text-slate-400 mb-1">
                      생년월일
                    </label>
                    <input
                      id="profile-date_of_birth"
                      type="text"
                      value={profileForm.date_of_birth}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, date_of_birth: e.target.value })
                      }
                      placeholder="예: March 3, 1990"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-phone_number" className="block text-xs text-slate-400 mb-1">
                      연락받을 전화번호
                    </label>
                    <input
                      id="profile-phone_number"
                      type="text"
                      value={profileForm.phone_number}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, phone_number: e.target.value })
                      }
                      placeholder="예: 604-555-0123"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="profile-address" className="block text-xs text-slate-400 mb-1">
                      주소
                    </label>
                    <input
                      id="profile-address"
                      type="text"
                      value={profileForm.address}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, address: e.target.value })
                      }
                      placeholder="예: 123 Main Street, Richmond, BC"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex gap-2 sm:col-span-2">
                    <button
                      type="submit"
                      disabled={profileSaving}
                      className="flex-1 py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-medium text-sm transition"
                    >
                      {profileSaving ? "저장 중..." : "프로필 저장"}
                    </button>
                    {savedProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileForm(savedProfile);
                          setProfileEditing(false);
                          setProfileError("");
                        }}
                        className="py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm border border-slate-700"
                      >
                        취소
                      </button>
                    )}
                  </div>
                </form>
              )}

              {profileError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg p-2.5">
                  {profileError}
                </p>
              )}
            </div>

            <h2 className="text-lg font-semibold">새 통화 미션 발신</h2>

            <form onSubmit={handleStartCall} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">시나리오 유형</label>
                <select
                  value={scenarioType}
                  onChange={(e) => setScenarioType(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="medical_booking">병원 예약 및 검진 문의</option>
                  <option value="reschedule_cancel">일정 변경 및 취소</option>
                  <option value="restaurant_booking">레스토랑 예약</option>
                  <option value="cra_government">CRA 및 정부기관 문의</option>
                  <option value="telecom_bank_insurance">통신사·은행·보험 문의</option>
                  <option value="auto_home_service">자동차·수리·생활서비스</option>
                  <option value="general_inquiry">일반 문의 및 확인</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">상대 기관 및 업체명</label>
                <input
                  type="text"
                  value={targetName}
                  onChange={(e) => setTargetName(e.target.value)}
                  placeholder="예: Richmond Family Clinic"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">수신 전화번호</label>
                <input
                  type="text"
                  value={targetPhone}
                  onChange={(e) => setTargetPhone(e.target.value)}
                  placeholder="예: +16045550123 또는 6045550123"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">요청 내용(미션 오더)</label>
                <textarea
                  rows={4}
                  value={missionOrder}
                  onChange={(e) => setMissionOrder(e.target.value)}
                  placeholder="예: 다음 주 화요일 오전 일반 검진 예약 및 혈액검사 의뢰서 문의"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
              </div>

              {errorMsg && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg p-2.5">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 font-medium text-sm transition"
              >
                {submitting ? "발신 요청 중..." : "전화 걸기 시작"}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <h3 className="text-xs font-semibold text-slate-400">최근 통화 목록</h3>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {calls.length === 0 ? (
                  <p className="text-xs text-slate-500">아직 기록된 통화가 없습니다.</p>
                ) : (
                  calls.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCallId(c.id)}
                      className={
                        "w-full text-left p-3 rounded-xl border text-xs transition " +
                        (c.id === selectedCallId
                          ? "bg-slate-800 border-indigo-500"
                          : "bg-slate-950 border-slate-800 hover:border-slate-700")
                      }
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-slate-200">
                          {c.target_name || c.target_phone}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {c.status}
                        </span>
                      </div>
                      <p className="text-slate-400 truncate mt-1">{c.mission_order}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </section>

          <section className="lg:col-span-7 space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                <button
    type="button"
    disabled={endingCall}
    onClick={handleEndCall}
    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white transition"
  >
    {endingCall ? "종료 중..." : "통화 종료"}
  </button>
                  <h2 className="text-lg font-semibold">실시간 영문·한글 자막</h2>
                  <span className="text-xs text-slate-400">
                    {selectedCall ? "상태: " + selectedCall.status : "통화를 선택하세요"}
                  </span>
                </div>

                {selectedCallId && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => joinBrowserConference(selectedCallId)}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium border border-slate-700"
                    >
                      {browserJoined ? "브라우저 재연결" : "브라우저 청취 연결"}
                    </button>
                    <button
                      type="button"
                      disabled={takeoverLoading}
                      onClick={handleToggleTakeover}
                      className={
                        "px-4 py-2 rounded-xl text-xs font-semibold transition disabled:opacity-50 " +
                        (isTakenOver
                          ? "bg-amber-500 hover:bg-amber-400 text-slate-950"
                          : "bg-emerald-600 hover:bg-emerald-500 text-white")
                      }
                    >
                      {takeoverLoading
                        ? "전환 중..."
                        : isTakenOver
                        ? "AI에게 넘기기"
                        : "대화 참여하기 (직접 말하기)"}
                    </button>
                  </div>
                )}
              </div>

              {needsMe && (
                <div
                  role="alert"
                  className="text-sm font-semibold text-amber-200 bg-amber-500/15 border border-amber-500/50 rounded-xl px-3 py-2"
                >
                  상대방이 AI가 답할 수 없는 것을 물었습니다. &quot;대화 참여하기&quot;를 눌러 직접 답해 주세요.
                </div>
              )}

              {statusNotice && (
                <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
                  {statusNotice}
                </div>
              )}

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 h-80 overflow-y-auto space-y-3">
                {messages.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    통화가 연결되면 실시간 대화 자막이 이곳에 표시됩니다.
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={
                        "p-3 rounded-xl text-sm space-y-1 " +
                        (m.speaker === "ai"
                          ? "bg-indigo-950/50 border border-indigo-800/50"
                          : m.speaker === "user"
                          ? "bg-emerald-950/40 border border-emerald-700/50"
                          : "bg-slate-900 border border-slate-800")
                      }
                    >
                      <div className="text-[11px] font-semibold text-slate-400">
                        {renderSpeakerLabel(m.speaker)}
                      </div>
                      <div className="text-slate-100">{m.transcript_en}</div>
                      {m.translation_ko && (
                        <div className="text-emerald-300 text-xs">{m.translation_ko}</div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-lg font-semibold">통화 결과 요약</h2>
              {selectedCall ? (
                <div className="space-y-3 text-sm">
                  <div className="text-xs text-slate-400 flex flex-wrap gap-4">
                    <span>수신 번호: {selectedCall.target_phone}</span>
                    <span>
                      통화 시간:{" "}
                      {selectedCall.duration_seconds != null
                        ? selectedCall.duration_seconds + "초"
                        : "-"}
                    </span>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 whitespace-pre-line text-slate-200">
                    {selectedCall.summary_ko ||
                      "통화 종료 후 한국어 요약이 자동으로 생성됩니다."}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">선택된 통화가 없습니다.</p>
              )}
            </div>
            <FeedbackCard callId={selectedCallId} />
          </section>
        </div>
      </div>
    </main>
  );
}