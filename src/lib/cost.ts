import type { JudgeRequest, MeetingCost } from "./types";

export const MAX_AGENDA_LENGTH = 2000;
export const MAX_ATTENDEES = 10000;
export const MAX_HOURLY_WAGE = 100_000_000;
export const MAX_DURATION_MIN = 1440;

export type ValidationResult =
  | { ok: true; data: JudgeRequest }
  | { ok: false; error: string };

function parseStrictNumber(value: unknown): number {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    return Number(value);
  }
  return Number.NaN;
}

/**
 * 데이터 계약(00-공통.md) 입력 검증 규칙:
 * - agenda: 비어 있으면 안 되고 2,000자 이하
 * - attendees: 1 이상 정수
 * - hourlyWage: 0 이상
 * - durationMin: 1 이상
 */
export function validateJudgeInput(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "요청 형식이 올바르지 않습니다." };
  }

  const record = raw as Record<string, unknown>;

  if (typeof record.agenda !== "string") {
    return { ok: false, error: "회의 안건을 문자열로 입력해 주세요." };
  }

  const agenda = record.agenda.trim();
  if (agenda.length === 0) {
    return { ok: false, error: "회의 안건을 입력해 주세요." };
  }
  if (agenda.length > MAX_AGENDA_LENGTH) {
    return {
      ok: false,
      error: `회의 안건은 ${MAX_AGENDA_LENGTH.toLocaleString("ko-KR")}자 이하로 입력해 주세요.`,
    };
  }

  const attendees = parseStrictNumber(record.attendees);
  if (
    !Number.isFinite(attendees) ||
    !Number.isInteger(attendees) ||
    attendees < 1
  ) {
    return {
      ok: false,
      error: "참석자 수는 1명 이상의 정수로 입력해 주세요.",
    };
  }
  if (attendees > MAX_ATTENDEES) {
    return {
      ok: false,
      error: `참석자 수는 ${MAX_ATTENDEES.toLocaleString("ko-KR")}명 이하로 입력해 주세요.`,
    };
  }

  const hourlyWage = parseStrictNumber(record.hourlyWage);
  if (!Number.isFinite(hourlyWage) || hourlyWage < 0) {
    return {
      ok: false,
      error: "평균 시급은 0원 이상의 숫자로 입력해 주세요.",
    };
  }
  if (hourlyWage > MAX_HOURLY_WAGE) {
    return {
      ok: false,
      error: "평균 시급 값이 너무 큽니다. 올바른 금액을 입력해 주세요.",
    };
  }

  const durationMin = parseStrictNumber(record.durationMin);
  if (!Number.isFinite(durationMin) || durationMin < 1) {
    return {
      ok: false,
      error: "회의 시간은 1분 이상의 숫자로 입력해 주세요.",
    };
  }
  if (durationMin > MAX_DURATION_MIN) {
    return {
      ok: false,
      error: "회의 시간은 1,440분(24시간) 이하로 입력해 주세요.",
    };
  }

  return {
    ok: true,
    data: {
      agenda,
      attendees,
      hourlyWage,
      durationMin,
    },
  };
}

/**
 * 회의 비용 계산 (AI가 계산하지 않고 코드가 결정적으로 계산)
 * - perPersonKrw = Math.round(hourlyWage * durationMin / 60)
 * - totalKrw = Math.round(attendees * hourlyWage * durationMin / 60)
 */
export function calculateMeetingCost(input: {
  attendees: number;
  hourlyWage: number;
  durationMin: number;
}): MeetingCost {
  const { attendees, hourlyWage, durationMin } = input;

  if (
    !Number.isFinite(attendees) ||
    !Number.isInteger(attendees) ||
    attendees < 1
  ) {
    throw new Error("참석자 수는 1명 이상의 정수여야 합니다.");
  }
  if (!Number.isFinite(hourlyWage) || hourlyWage < 0) {
    throw new Error("평균 시급은 0원 이상의 숫자여야 합니다.");
  }
  if (!Number.isFinite(durationMin) || durationMin < 1) {
    throw new Error("회의 시간은 1분 이상의 숫자여야 합니다.");
  }

  const perPersonKrw = Math.round((hourlyWage * durationMin) / 60);
  const totalKrw = Math.round((attendees * hourlyWage * durationMin) / 60);

  return {
    totalKrw,
    perPersonKrw,
  };
}

export function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString("ko-KR")}원`;
}

export function formatTotalHours(
  attendees: number,
  durationMin: number
): string {
  const totalMin = Math.round(attendees * durationMin);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) {
    return `${mins}분`;
  }
  if (mins === 0) {
    return `${hours}시간`;
  }
  return `${hours}시간 ${mins}분`;
}
