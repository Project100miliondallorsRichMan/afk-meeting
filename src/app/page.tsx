"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  MAX_AGENDA_LENGTH,
  MAX_ATTENDEES,
  MAX_DURATION_MIN,
  MAX_HOURLY_WAGE,
  calculateMeetingCost,
  formatKrw,
  formatTotalHours,
  validateJudgeInput,
} from "@/lib/cost";
import { DEFAULT_SAMPLE, SAMPLE_PRESETS, type SamplePreset } from "@/lib/samples";
import type { JudgeResponse } from "@/lib/types";
import { ResultCard } from "@/components/ResultCard";

interface SharedPayload {
  agenda: string;
  attendees: number;
  hourlyWage: number;
  durationMin: number;
  result: JudgeResponse;
}

function encodeSharePayload(payload: SharedPayload): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeSharePayload(encoded: string): SharedPayload | null {
  try {
    const padded = encoded
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as SharedPayload;
    if (
      parsed &&
      typeof parsed.agenda === "string" &&
      parsed.result &&
      ["meeting", "async", "email"].includes(parsed.result.verdict) &&
      typeof parsed.result.reason === "string" &&
      typeof parsed.result.draft === "string" &&
      parsed.result.cost &&
      typeof parsed.result.cost.totalKrw === "number"
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export default function HomePage() {
  const [agenda, setAgenda] = useState("");
  const [attendees, setAttendees] = useState("6");
  const [hourlyWage, setHourlyWage] = useState("30000");
  const [durationMin, setDurationMin] = useState("60");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<JudgeResponse | null>(null);
  const [judgedMeta, setJudgedMeta] = useState<{
    attendees: number;
    durationMin: number;
  } | null>(null);

  const resultContainerRef = useRef<HTMLDivElement | null>(null);

  // Restore shared result from URL hash if present
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith("#r=")) {
      const decoded = decodeSharePayload(hash.slice(3));
      if (decoded) {
        setAgenda(decoded.agenda);
        setAttendees(String(decoded.attendees));
        setHourlyWage(String(decoded.hourlyWage));
        setDurationMin(String(decoded.durationMin));
        setResult(decoded.result);
        setJudgedMeta({
          attendees: decoded.attendees,
          durationMin: decoded.durationMin,
        });
      }
    }
  }, []);

  const previewCost = useMemo(() => {
    const att = Number(attendees);
    const wage = Number(hourlyWage);
    const dur = Number(durationMin);
    if (
      !Number.isInteger(att) ||
      att < 1 ||
      att > MAX_ATTENDEES ||
      !Number.isInteger(wage) ||
      wage < 0 ||
      wage > MAX_HOURLY_WAGE ||
      !Number.isInteger(dur) ||
      dur < 1 ||
      dur > MAX_DURATION_MIN
    ) {
      return null;
    }
    try {
      return {
        ...calculateMeetingCost({
          attendees: att,
          hourlyWage: wage,
          durationMin: dur,
        }),
        hoursLabel: formatTotalHours(att, dur),
      };
    } catch {
      return null;
    }
  }, [attendees, hourlyWage, durationMin]);

  function applySample(preset: SamplePreset) {
    setAgenda(preset.agenda);
    setAttendees(String(preset.attendees));
    setHourlyWage(String(preset.hourlyWage));
    setDurationMin(String(preset.durationMin));
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;

    const validation = validateJudgeInput({
      agenda,
      attendees,
      hourlyWage,
      durationMin,
    });

    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/judge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.data),
      });

      const payload = (await res.json().catch(() => null)) as
        | JudgeResponse
        | { error?: string }
        | null;

      if (!res.ok || !payload || !("verdict" in payload)) {
        const message =
          payload && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "판정 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.";
        setError(message);
        return;
      }

      setResult(payload);
      setJudgedMeta({
        attendees: validation.data.attendees,
        durationMin: validation.data.durationMin,
      });

      if (window.innerWidth < 1024 && resultContainerRef.current) {
        window.setTimeout(() => {
          resultContainerRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 50);
      }
    } catch {
      setError("네트워크 연결에 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyShareLink(): Promise<boolean> {
    if (!result || !judgedMeta) return false;
    const encoded = encodeSharePayload({
      agenda,
      attendees: judgedMeta.attendees,
      hourlyWage: Number(hourlyWage) || 0,
      durationMin: judgedMeta.durationMin,
      result,
    });
    const shareUrl = `${window.location.origin}${window.location.pathname}#r=${encoded}`;
    window.history.replaceState(null, "", `#r=${encoded}`);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Header: 본업과 생산적인 활동을 더 편하게, 더 잘 할 수 있는 AI (D 항목 명확 반영) */}
      <header className="mb-7">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <span>본업과 생산적인 활동을 더 편하게, 더 잘 할 수 있는 AI · 공부 · 업무 · 연구 · 운영</span>
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          이 회의, 꼭 해야 할까요?
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
          AI가 불필요한 회의 시간과 비용을 줄여 본업과 생산적인 활동에 집중할 수
          있도록 돕습니다. 안건을 입력하면{" "}
          <strong className="font-semibold text-slate-800">
            회의 · 비동기 · 메일
          </strong>
          을 판정하고, 회의 비용과 바로 보낼 대체 메시지 초안을 만들어 드립니다.
        </p>
      </header>

      {/* Main 2-column grid (visible side-by-side on desktop without scrolling) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Input form */}
        <section
          aria-label="회의 정보 입력"
          className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm lg:col-span-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              1. 회의 정보 입력
            </h2>
            <button
              type="button"
              onClick={() => applySample(DEFAULT_SAMPLE)}
              disabled={loading}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              샘플 채우기
            </button>
          </div>

          {/* Domain quick-fill chips for broad user scalability (공부/업무/연구/운영) */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {SAMPLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={loading}
                onClick={() => applySample(preset)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50/70 hover:text-indigo-700 disabled:opacity-50"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
            {/* Agenda — 정본 라벨: 회의 안건 */}
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="agenda"
                  className="block text-sm font-semibold text-slate-800"
                >
                  회의 안건
                </label>
                <span
                  className={`text-xs ${
                    agenda.length > MAX_AGENDA_LENGTH
                      ? "font-semibold text-rose-600"
                      : "text-slate-400"
                  }`}
                >
                  {agenda.length.toLocaleString("ko-KR")} /{" "}
                  {MAX_AGENDA_LENGTH.toLocaleString("ko-KR")}자
                </span>
              </div>
              <textarea
                id="agenda"
                name="agenda"
                rows={4}
                value={agenda}
                onChange={(e) => {
                  setAgenda(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="예: 주간 프로젝트 진행 상황 공유 및 다음 주 할 일 확인"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            {/* Numeric inputs — 정본 라벨: 참석자 수, 평균 시급, 회의 시간 (단위는 보조 표기) */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="attendees"
                  className="block text-xs font-semibold text-slate-700"
                >
                  참석자 수
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="attendees"
                    name="attendees"
                    type="number"
                    min={1}
                    max={MAX_ATTENDEES}
                    step={1}
                    inputMode="numeric"
                    value={attendees}
                    onChange={(e) => {
                      setAttendees(e.target.value);
                      if (error) setError(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-3 pr-7 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400"
                  >
                    명
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="hourlyWage"
                  className="block text-xs font-semibold text-slate-700"
                >
                  평균 시급
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="hourlyWage"
                    name="hourlyWage"
                    type="number"
                    min={0}
                    max={MAX_HOURLY_WAGE}
                    step={1}
                    inputMode="numeric"
                    value={hourlyWage}
                    onChange={(e) => {
                      setHourlyWage(e.target.value);
                      if (error) setError(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-3 pr-7 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400"
                  >
                    원
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="durationMin"
                  className="block text-xs font-semibold text-slate-700"
                >
                  회의 시간
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="durationMin"
                    name="durationMin"
                    type="number"
                    min={1}
                    max={MAX_DURATION_MIN}
                    step={1}
                    inputMode="numeric"
                    value={durationMin}
                    onChange={(e) => {
                      setDurationMin(e.target.value);
                      if (error) setError(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-3 pr-7 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400"
                  >
                    분
                  </span>
                </div>
              </div>
            </div>

            {/* Instant live cost preview */}
            {previewCost && (
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 border border-slate-100">
                <span>예상 회의 비용 (총 {previewCost.hoursLabel})</span>
                <span className="font-bold text-slate-900">
                  {formatKrw(previewCost.totalKrw)}
                  <span className="ml-1 font-normal text-slate-500">
                    (1인당 {formatKrw(previewCost.perPersonKrw)})
                  </span>
                </span>
              </div>
            )}

            {/* Error alert */}
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
              >
                {error}
              </div>
            )}

            {/* Submit button — 정본 버튼: 판정하기 */}
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-indigo-400"
            >
              {loading ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                  <span>판정하는 중...</span>
                </>
              ) : (
                "판정하기"
              )}
            </button>
          </form>
        </section>

        {/* Right: Result card or empty state */}
        <div ref={resultContainerRef} className="lg:col-span-7">
          {loading ? (
            <section
              aria-live="polite"
              className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-indigo-100 bg-white p-8 text-center shadow-sm"
            >
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-100 border-t-indigo-600" />
              <p className="mt-4 text-base font-bold text-slate-900">
                AI가 회의 필요성을 분석하고 있습니다
              </p>
              <p className="mt-1.5 text-sm text-slate-500">
                판정 결과, 비용 계산, 바로 보낼 초안을 정리 중입니다...
              </p>
            </section>
          ) : result && judgedMeta ? (
            <ResultCard
              result={result}
              attendees={judgedMeta.attendees}
              durationMin={judgedMeta.durationMin}
              onCopyShareLink={handleCopyShareLink}
            />
          ) : (
            <section className="flex min-h-[380px] flex-col justify-between rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 sm:p-8">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  2. 판정 결과와 대체 초안이 여기에 표시됩니다
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  왼쪽에서 <strong className="font-semibold">샘플 채우기</strong>{" "}
                  또는 직접 입력 후{" "}
                  <strong className="font-semibold">판정하기</strong>를 눌러
                  보세요.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-3.5">
                    <span className="inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                      회의 필요
                    </span>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      일정 충돌 조율, 갈등 해결, 브레인스토밍 등 실시간 합의가
                      꼭 필요할 때
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                    <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      비동기로 대체
                    </span>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      진행 공유, 문서 리뷰, 스터디 피드백, 투표 등 각자 시간에
                      답해도 될 때
                    </p>
                  </div>

                  <div className="rounded-xl border border-sky-100 bg-sky-50/50 p-3.5">
                    <span className="inline-block rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-800">
                      메일로 대체
                    </span>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      휴무 안내, 점검 공지, 장소 변경 등 답이 필요 없는 일방향
                      안내일 때
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500 border border-slate-100">
                회의 비용은 AI 추정이 아닌 정확한 수식(참석자 수 × 평균 시급 ×
                회의 시간 ÷ 60)으로 계산되며, 로그인 없이 바로 사용할 수
                있습니다.
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
