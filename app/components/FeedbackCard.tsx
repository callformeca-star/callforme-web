"use client";

import { useEffect, useState } from "react";
import { LANG_HEADER } from "../lang";
import { useLang } from "../lang/client";
import { ISSUE_CODES, outcomeLabel, OUTCOMES } from "../lib/feedback";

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
  const lang = useLang();
  const t = lang.text.feedback;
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
        headers: { "Content-Type": "application/json", [LANG_HEADER]: lang.code },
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
        setNotice(data.error || t.failed);
      } else {
        setNotice(t.sent);
        setComment("");
        setIssueTags([]);
        await loadFeedbacks();
      }
    } catch {
      setNotice(lang.text.networkError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card space-y-4">
      <h2 className="text-lg font-bold">{t.title}</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="feedback-name" className="field-label">
              {t.name}
            </label>
            <input
              id="feedback-name"
              type="text"
              value={testerName}
              onChange={(e) => setTesterName(e.target.value)}
              placeholder={t.nameExample}
              className="field block"
            />
          </div>

          <div>
            <p className="field-label">{t.outcome}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {OUTCOMES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={outcome === value}
                  onClick={() => setOutcome(value)}
                  className={
                    "rounded-xl border-2 py-2 text-sm font-semibold transition " +
                    (outcome === value
                      ? "border-coral bg-coral-soft text-coral-deep"
                      : "border-line hover:border-sun-400")
                  }
                >
                  {t.outcomes[value]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <p className="field-label">{t.issue}</p>
          <div className="flex flex-wrap gap-2">
            {ISSUE_CODES.map((code) => {
              const active = issueTags.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTag(code)}
                  className={
                    "rounded-full border-2 px-3 py-1.5 text-sm font-semibold transition " +
                    (active
                      ? "border-coral bg-coral-soft text-coral-deep"
                      : "border-line hover:border-sun-400")
                  }
                >
                  {t.issues[code]}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="feedback-comment" className="field-label">
            {t.comment}
          </label>
          <textarea
            id="feedback-comment"
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t.commentExample}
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
          {saving ? t.sending : t.send}
        </button>
      </form>

      {feedbacks.length > 0 && (
        <div className="space-y-2 border-t border-line pt-4">
          <h3 className="text-sm font-bold">{t.mine}</h3>
          <div className="space-y-2">
            {feedbacks.map((fb) => (
              <div
                key={fb.id}
                className="space-y-1 rounded-xl bg-page p-3 text-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{fb.tester_name || t.anonymous}</span>
                  <span className="text-soft">
                    {outcomeLabel(fb.outcome, lang)}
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
