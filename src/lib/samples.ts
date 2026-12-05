import type { JudgeRequest } from "./types";

export interface SamplePreset extends JudgeRequest {
  id: string;
  label: string;
  domain: "업무" | "공부" | "연구" | "운영";
}

/**
 * 기본 `샘플 채우기` 버튼 클릭 시 채워지는 대표 샘플
 * (생산성 절감 임팩트가 즉시 드러나는 주간 공유 케이스)
 */
export const DEFAULT_SAMPLE: SamplePreset = {
  id: "work-async",
  label: "업무 · 주간공유",
  domain: "업무",
  agenda: "주간 프로젝트 진행 상황 공유 및 다음 주 각자 담당 업무 업데이트",
  attendees: 6,
  hourlyWage: 30000,
  durationMin: 60,
};

/**
 * 공부 · 업무 · 연구 · 운영 전 영역을 아우르는 빠른 예시
 */
export const SAMPLE_PRESETS: SamplePreset[] = [
  DEFAULT_SAMPLE,
  {
    id: "work-meeting",
    label: "업무 · 일정충돌",
    domain: "업무",
    agenda:
      "마케팅팀과 개발팀 간 신규 캠페인 오픈 일정 충돌 조율 및 우선순위 최종 합의",
    attendees: 6,
    hourlyWage: 35000,
    durationMin: 60,
  },
  {
    id: "study-async",
    label: "공부 · 스터디",
    domain: "공부",
    agenda:
      "알고리즘 스터디 이번 주 풀이 코드 공유 및 서로의 코드에 대한 간단한 코멘트 남기기",
    attendees: 5,
    hourlyWage: 12000,
    durationMin: 45,
  },
  {
    id: "research-meeting",
    label: "연구 · 랩미팅",
    domain: "연구",
    agenda:
      "신규 논문 주제 선정을 위한 연구실 초기 아이디어 브레인스토밍 및 방향성 토론",
    attendees: 5,
    hourlyWage: 20000,
    durationMin: 60,
  },
  {
    id: "ops-email",
    label: "운영 · 공지",
    domain: "운영",
    agenda: "신입 부원 오리엔테이션 장소 변경 및 입장 시간 확정 공지",
    attendees: 25,
    hourlyWage: 12000,
    durationMin: 15,
  },
];
