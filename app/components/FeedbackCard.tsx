"use client";

import { useEffect, useState } from "react";
import { ISSUE_OPTIONS, OUTCOME_OPTIONS, outcomeLabel } from "../lib/feedback";

interface FeedbackItem {
  id: string;
  call_id?: string | null;
  tester_name?: string | null;
  outcome: string;
  issue_tags?: string[] | null;
  comment?: string | null;
  created_at?: string;
}

export default function FeedbackCard({
  callId,
  testerKey,
}: {
  callId: string | null;
  testerKey: string;
}) {
  const [testerName, setTesterName] = useState("");
  const [outcome, setOutcome] = useState("success");
  const [issueTags, setIssueTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);

  async function loadFeedbacks() {
    try {
      const res = await fetch(`/api/feedback?testerKey=${encodeURIComponent(testerKey)}`, { cache: "no-store" });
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
    if (testerKey) loadFeedbacks();
  }, [testerKey]);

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
          testerKey,
          testerName: testerName.trim(),
          outcome,
          issueTags,
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        setNotice(data.error || "피드백 저장에 실패했습니다.");
      } else {
        setNotice("고맙습니다. 의견이 개발자에게 전달됐어요.");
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
    <div className="card space-y-4">
      <h2 className="text-lg font-bold">써보니 어떠셨나요?</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="feedback-name" className="field-label">
              이름이나 별명 (선택)
            </label>
            <input
              id="feedback-name"
              type="text"
              value={testerName}
              onChange={(e) => setTesterName(e.target.value)}
              placeholder="안 적으면 익명"
              className="field block"
            />
          </div>

          <div>
            <p className="field-label">부탁한 일이 됐나요?</p>
            <div className="grid grid-cols-3 gap-1.5">
              {OUTCOME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={outcome === opt.value}
                  onClick={() => setOutcome(opt.value)}
                  className={
                    "rounded-xl border-2 py-2 text-sm font-semibold transition " +
                    (outcome === opt.value
                      ? "border-coral bg-coral-soft text-coral-deep"
                      : "border-line hover:border-sun-400")
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <p className="field-label">아쉬웠던 점 (여러 개 선택 가능)</p>
          <div className="flex flex-wrap gap-2">
            {ISSUE_OPTIONS.map((tag) => {
              const active = issueTags.includes(tag.code);
              return (
                <button
                  key={tag.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTag(tag.code)}
                  className={
                    "rounded-full border-2 px-3 py-1.5 text-sm font-semibold transition " +
                    (active
                      ? "border-coral bg-coral-soft text-coral-deep"
                      : "border-line hover:border-sun-400")
                  }
                >
                  {tag.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="feedback-comment" className="field-label">
            한 줄 의견
          </label>
          <textarea
            id="feedback-comment"
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="좋았던 점, 불안했던 점, 다시 쓸 것 같은지 편하게 적어 주세요."
            className="field block"
          />
        </div>

        {notice && (
          <p role="status" className="rounded-xl bg-sun-100 p-3 text-sm">
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="btn-quiet w-full py-3"
        >
          {saving ? "저장 중..." : "의견 보내기"}
        </button>
      </form>

      {feedbacks.length > 0 && (
        <div className="space-y-2 border-t border-line pt-4">
          <h3 className="text-sm font-bold">내가 남긴 의견</h3>
          <div className="space-y-2">
            {feedbacks.map((fb) => (
              <div
                key={fb.id}
                className="space-y-1 rounded-xl bg-page p-3 text-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{fb.tester_name || "익명"}</span>
                  <span className="text-soft">
                    {outcomeLabel(fb.outcome)}
                  </span>
                </div>
                {fb.comment && <p className="text-soft">{fb.comment}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
