"use client";

import { useEffect, useRef, useState } from "react";
import { formatKrw, formatTotalHours } from "@/lib/cost";
import type { JudgeResponse, Verdict } from "@/lib/types";

interface ResultCardProps {
  result: JudgeResponse;
  attendees: number;
  durationMin: number;
  onCopyShareLink?: () => Promise<boolean>;
}

const VERDICT_META: Record<
  Verdict,
  {
    badge: string;
    headline: string;
    draftTitle: string;
    badgeClass: string;
    cardBorderClass: string;
    accentBgClass: string;
  }
> = {
  meeting: {
    badge: "회의 필요",
    headline: "실시간으로 모여 빠르게 합의하는 것이 좋아요",
    draftTitle: "바로 보내는 회의 안내 및 사전 준비 초안",
    badgeClass:
      "bg-rose-100 text-rose-800 border-rose-200 ring-1 ring-rose-200/70",
    cardBorderClass: "border-rose-200/90",
    accentBgClass: "bg-rose-50/70 border-rose-100 text-rose-900",
  },
  async: {
    badge: "비동기로 대체",
    headline: "회의 대신 메신저·문서로 충분히 해결할 수 있어요",
    draftTitle: "바로 보내는 비동기 협업 요청 초안",
    badgeClass:
      "bg-emerald-100 text-emerald-800 border-emerald-200 ring-1 ring-emerald-200/70",
    cardBorderClass: "border-emerald-200/90",
    accentBgClass: "bg-emerald-50/80 border-emerald-200/80 text-emerald-950",
  },
  email: {
    badge: "메일로 대체",
    headline: "논의 없이 한 번의 메일 공지로 끝낼 수 있어요",
    draftTitle: "바로 보내는 메일 본문 초안",
    badgeClass:
      "bg-sky-100 text-sky-800 border-sky-200 ring-1 ring-sky-200/70",
    cardBorderClass: "border-sky-200/90",
    accentBgClass: "bg-sky-50/80 border-sky-200/80 text-sky-950",
  },
};

export function ResultCard({
  result,
  attendees,
  durationMin,
  onCopyShareLink,
}: ResultCardProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "fallback">(
    "idle"
  );
  const [linkStatus, setLinkStatus] = useState<"idle" | "copied" | "fallback">(
    "idle"
  );
  const draftRef = useRef<HTMLTextAreaElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const meta = VERDICT_META[result.verdict];
  const totalTimeLabel = formatTotalHours(attendees, durationMin);
  const monthlySavingKrw = result.cost.totalKrw * 4;

  useEffect(() => {
    setCopyStatus("idle");
    setLinkStatus("idle");
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [result.draft]);

  function selectDraftText() {
    const el = draftRef.current;
    if (!el) return;
    el.focus();
    el.select();
    try {
      el.setSelectionRange(0, el.value.length);
    } catch {
      // Some environments do not support setSelectionRange on readonly controls
    }
  }

  function showCopiedBriefly() {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    setCopyStatus("copied");
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus("idle");
      copyTimerRef.current = null;
    }, 2000);
  }

  async function handleCopyDraft() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(result.draft);
        showCopiedBriefly();
        return;
      }
      throw new Error("Clipboard API unavailable");
    } catch {
      try {
        selectDraftText();
        const copied =
          typeof document.execCommand === "function" &&
          document.execCommand("copy");
        if (copied) {
          showCopiedBriefly();
          return;
        }
      } catch {
        // Fall through to manual copy guidance
      }
      selectDraftText();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      setCopyStatus("fallback");
    }
  }

  async function handleShareLink() {
    if (!onCopyShareLink) return;
    const ok = await onCopyShareLink();
    setLinkStatus(ok ? "copied" : "fallback");
    window.setTimeout(() => setLinkStatus("idle"), 2000);
  }

  return (
    <section
      aria-label="판정 결과"
      className={`rounded-2xl border bg-white p-6 shadow-sm transition-all ${meta.cardBorderClass}`}
    >
      {/* Top verdict header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            data-testid="verdict-badge"
            className={`inline-flex items-center rounded-full border px-3.5 py-1 text-sm font-bold tracking-tight ${meta.badgeClass}`}
          >
            {meta.badge}
          </span>
          <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            {result.verdict}
          </span>
        </div>

        {onCopyShareLink && (
          <div className="flex items-center gap-2">
            {linkStatus === "copied" && (
              <span className="text-xs font-medium text-emerald-700">
                링크 복사됨
              </span>
            )}
            {linkStatus === "fallback" && (
              <span className="text-xs font-medium text-amber-700">
                주소창에서 복사해 주세요
              </span>
            )}
            <button
              type="button"
              onClick={handleShareLink}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
            >
              링크 복사
            </button>
          </div>
        )}
      </div>

      <h2 className="mt-3 text-xl font-bold text-slate-900">{meta.headline}</h2>

      {/* Cost & productivity impact */}
      <div className={`mt-4 rounded-xl border p-4 ${meta.accentBgClass}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold">
            이 회의 비용:{" "}
            <span className="text-lg font-extrabold">
              {formatKrw(result.cost.totalKrw)}
            </span>{" "}
            <span className="font-medium opacity-80">
              (1인당 {formatKrw(result.cost.perPersonKrw)})
            </span>
          </p>
          <span className="text-xs font-medium opacity-80">
            총 투입 시간: {totalTimeLabel} ({attendees}명 × {durationMin}분)
          </span>
        </div>

        {result.verdict !== "meeting" ? (
          <div className="mt-2.5 border-t border-current/10 pt-2.5 text-sm">
            <p className="font-bold">
              회의를 줄이면 약 {formatKrw(result.cost.totalKrw)}과 팀 시간{" "}
              {totalTimeLabel}을 아낄 수 있어요 (추정)
            </p>
            {result.cost.totalKrw > 0 && (
              <p className="mt-0.5 text-xs opacity-80">
                주 1회 반복 회의라면 월 약 {formatKrw(monthlySavingKrw)} 절감
                효과가 기대됩니다 (회의 비용 전액 기준 추정).
              </p>
            )}
          </div>
        ) : (
          <p className="mt-2 border-t border-current/10 pt-2 text-xs opacity-90">
            실시간 논의가 꼭 필요한 안건입니다. 아래 사전 준비 안내를 먼저
            공유하면 회의 시간을 줄이고 본업 집중 시간을 지킬 수 있습니다.
          </p>
        )}
      </div>

      {/* AI Reason */}
      <div className="mt-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          AI 판정 이유
        </h3>
        <p
          data-testid="verdict-reason"
          className="mt-1.5 rounded-xl bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-800 border border-slate-100"
        >
          {result.reason}
        </p>
      </div>

      {/* Ready-to-send Draft */}
      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {meta.draftTitle}
          </h3>
          <div
            className="flex items-center gap-2.5"
            data-copy-status={copyStatus}
          >
            {copyStatus === "copied" && (
              <span
                role="status"
                aria-live="polite"
                className="text-xs font-semibold text-emerald-700"
              >
                복사됨
              </span>
            )}
            {copyStatus === "fallback" && (
              <span
                role="status"
                aria-live="polite"
                className="text-xs font-semibold text-amber-700"
              >
                직접 복사해 주세요
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyDraft}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99]"
            >
              초안 복사
            </button>
          </div>
        </div>

        <textarea
          ref={draftRef}
          readOnly
          aria-label="대체 메시지 초안"
          value={result.draft}
          rows={6}
          className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-800 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
      </div>
    </section>
  );
}
