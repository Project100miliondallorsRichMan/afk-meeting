export type Verdict = "meeting" | "async" | "email";

export interface JudgeRequest {
  agenda: string;
  attendees: number;
  hourlyWage: number;
  durationMin: number;
}

export interface MeetingCost {
  totalKrw: number;
  perPersonKrw: number;
}

export interface JudgeResponse {
  verdict: Verdict;
  reason: string;
  cost: MeetingCost;
  draft: string;
}

export interface JudgeErrorResponse {
  error: string;
}
