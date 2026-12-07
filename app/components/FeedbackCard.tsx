"use client";

import { useEffect, useState } from "react";

interface FeedbackItem {
  id: string;
  call_id?: string | null;
  tester_name?: string | null;
  outcome: string;
  issue_tags?: string[] | null;
  comment?: string | null;
  created_at?: string;
}

const ISSUE_OPTIONS = [
  { code: "TIMING_INTERRUPT", label: "말 끊김·끼어들기" },
  { code: "INFO_ACCURACY", label: "이름·철자·날짜 오류" },
  { code: "GUARDRAIL_ESCALATION", label: "본인 확인·개입 필요" },
  { code: "STT_TTS_QUALITY", label: "음성 인식·억양 지연" },
  { code: "SCENARIO_FLOW", label: "대화 흐름·마무리 아쉬움" },
];

const OUTCOME_OPTIONS = [
  { value: "success", label: "성공" },
  { value: "partial", label: "부분 성공" },
  { value: "fail", label: "실패" },
];

export default function FeedbackCard({ callId }: { callId: string | null }) {
  const [testerName, setTesterName] = useState("Dongwoo Go");
  const [outcome, setOutcome] = useState("success");
  const [issueTags, setIssueTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);

  async function loadFeedbacks() {
    try {
      const res = await fetch("/api/feedback", { cache: "no-store" });
      const data = await res.json();
      const list = data.feedbacks || data.data || (Array.isArray(data) ? data : []);
      if (Array.isArray(list)) {
        setFeedbacks(list.slice(0, 5));
      }
    } catch {
      // ignore fetch error
    }
  }

  useEffect(() => {
    loadFeedbacks();
  }, []);

  function toggleTag(code: string) {
    setIssueTags((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callId,
          call_id: callId,
          testerName: testerName.trim() || "Dongwoo Go",
          tester_name: testerName.trim() || "Dongwoo Go",
          outcome,
          issueTags,
          issue_tags: issueTags,
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        setNotice(data.error || "피드백 저장에 실패했습니다.");
      } else {
        setNotice("피드백이 저장되었습니다.");
        setComment("");
        setIssueTags([]);
        await loadFeedbacks();
      }
    } catch {
      setNotice("네트워크 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
      <h2 className="text-lg font-semibold">피드백 남기기</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">테스터 이름</label>
            <input
              type="text"
              value={testerName}
              onChange={(e) => setTesterName(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">목표 달성 여부</label>
            <div className="grid grid-cols-3 gap-1.5">
              {OUTCOME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setOutcome(opt.value)}
                  className={
                    "py-2 rounded-xl text-xs font-medium border transition " +
                    (outcome === opt.value
                      ? "bg-indigo-600 border-indigo-500 text-white"
                      : "bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500")
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1.5">발견된 이슈 태그 (복수 선택)</label>
          <div className="flex flex-wrap gap-2">
            {ISSUE_OPTIONS.map((tag) => {
              const active = issueTags.includes(tag.code);
              return (
                <button
                  key={tag.code}
                  type="button"
                  onClick={() => toggleTag(tag.code)}
                  className={
                    "px-3 py-1.5 rounded-lg text-xs border transition " +
                    (active
                      ? "bg-amber-500/20 border-amber-400 text-amber-200"
                      : "bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500")
                  }
                >
                  {tag.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">개선 의견 및 특이사항</label>
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="가장 어색했거나 좋았던 순간을 한 줄로 남겨주세요."
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
          />
        </div>

        {notice && (
          <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-medium text-sm transition"
        >
          {saving ? "저장 중..." : "피드백 저장"}
        </button>
      </form>

      {feedbacks.length > 0 && (
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <h3 className="text-xs font-semibold text-slate-400">최근 피드백</h3>
          <div className="space-y-2">
            {feedbacks.map((fb) => (
              <div
                key={fb.id}
                className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between text-slate-300">
                  <span className="font-semibold">{fb.tester_name || "익명"}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {fb.outcome}
                  </span>
                </div>
                {fb.comment && <p className="text-slate-400">{fb.comment}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
