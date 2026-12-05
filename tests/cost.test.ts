import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_ATTENDEES,
  MAX_DURATION_MIN,
  MAX_HOURLY_WAGE,
  calculateMeetingCost,
  formatKrw,
  formatTotalHours,
  validateJudgeInput,
} from "../src/lib/cost.ts";

test("calculateMeetingCost: 6명, 시급 30,000, 60분 -> 총 180,000원, 1인당 30,000원", () => {
  const res = calculateMeetingCost({
    attendees: 6,
    hourlyWage: 30000,
    durationMin: 60,
  });
  assert.deepEqual(res, { totalKrw: 180000, perPersonKrw: 30000 });
});

test("calculateMeetingCost: 1명, 시급 0, 30분 -> 0원", () => {
  const res = calculateMeetingCost({
    attendees: 1,
    hourlyWage: 0,
    durationMin: 30,
  });
  assert.deepEqual(res, { totalKrw: 0, perPersonKrw: 0 });
});

test("calculateMeetingCost: 7명, 시급 25,000, 45분 -> 정확한 반올림 정수", () => {
  const res = calculateMeetingCost({
    attendees: 7,
    hourlyWage: 25000,
    durationMin: 45,
  });
  assert.deepEqual(res, { totalKrw: 131250, perPersonKrw: 18750 });
});

test("calculateMeetingCost: 소수점이 발생하는 경우(7명, 시급 25,000, 40분) 반올림 정수", () => {
  const res = calculateMeetingCost({
    attendees: 7,
    hourlyWage: 25000,
    durationMin: 40,
  });
  assert.deepEqual(res, { totalKrw: 116667, perPersonKrw: 16667 });
});

test("calculateMeetingCost: 상한 경계값(1000명, 10,000,000원, 1440분) 허용", () => {
  const res = calculateMeetingCost({
    attendees: MAX_ATTENDEES,
    hourlyWage: MAX_HOURLY_WAGE,
    durationMin: MAX_DURATION_MIN,
  });
  assert.equal(res.perPersonKrw, 240_000_000);
  assert.equal(res.totalKrw, 240_000_000_000);
});

test("calculateMeetingCost: 음수, 0명, 소수, 상한 초과, NaN은 오류 발생", () => {
  assert.throws(() =>
    calculateMeetingCost({ attendees: 0, hourlyWage: 30000, durationMin: 60 })
  );
  assert.throws(() =>
    calculateMeetingCost({
      attendees: 1001,
      hourlyWage: 30000,
      durationMin: 60,
    })
  );
  assert.throws(() =>
    calculateMeetingCost({ attendees: 3, hourlyWage: -100, durationMin: 60 })
  );
  assert.throws(() =>
    calculateMeetingCost({
      attendees: 3,
      hourlyWage: 30000.5,
      durationMin: 60,
    })
  );
  assert.throws(() =>
    calculateMeetingCost({
      attendees: 3,
      hourlyWage: 10_000_001,
      durationMin: 60,
    })
  );
  assert.throws(() =>
    calculateMeetingCost({ attendees: 3, hourlyWage: 30000, durationMin: 30.5 })
  );
  assert.throws(() =>
    calculateMeetingCost({ attendees: 3, hourlyWage: 30000, durationMin: 1441 })
  );
  assert.throws(() =>
    calculateMeetingCost({
      attendees: Number.NaN,
      hourlyWage: 30000,
      durationMin: 60,
    })
  );
});

test("validateJudgeInput: 정상 입력 및 경계값 통과", () => {
  const res = validateJudgeInput({
    agenda: "  신규 기능 출시 일정 논의  ",
    attendees: 6,
    hourlyWage: 30000,
    durationMin: 60,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.agenda, "신규 기능 출시 일정 논의");
  }

  const maxEdge = validateJudgeInput({
    agenda: "경계값 테스트",
    attendees: 1000,
    hourlyWage: 10_000_000,
    durationMin: 1440,
  });
  assert.equal(maxEdge.ok, true);
});

test("validateJudgeInput: 빈 안건, 2000자 초과, 소수/상한 초과 값 모두 한국어 오류로 거부", () => {
  const invalidPayloads = [
    { agenda: "   ", attendees: 3, hourlyWage: 30000, durationMin: 30 },
    { agenda: "가".repeat(2001), attendees: 3, hourlyWage: 30000, durationMin: 30 },
    { agenda: "테스트", attendees: 0, hourlyWage: 30000, durationMin: 30 },
    { agenda: "테스트", attendees: 2.5, hourlyWage: 30000, durationMin: 30 },
    { agenda: "테스트", attendees: 1001, hourlyWage: 30000, durationMin: 30 },
    { agenda: "테스트", attendees: 2, hourlyWage: -1, durationMin: 30 },
    { agenda: "테스트", attendees: 2, hourlyWage: 30000.5, durationMin: 30 },
    { agenda: "테스트", attendees: 2, hourlyWage: 10_000_001, durationMin: 30 },
    { agenda: "테스트", attendees: 2, hourlyWage: 30000, durationMin: 0 },
    { agenda: "테스트", attendees: 2, hourlyWage: 30000, durationMin: 45.5 },
    { agenda: "테스트", attendees: 2, hourlyWage: 30000, durationMin: 1441 },
    { agenda: "테스트", attendees: "abc", hourlyWage: 30000, durationMin: 30 },
  ];

  for (const payload of invalidPayloads) {
    const res = validateJudgeInput(payload);
    assert.equal(res.ok, false, `Expected failure for ${JSON.stringify(payload)}`);
    if (!res.ok) {
      assert.match(res.error, /[가-힣]/);
    }
  }
});

test("formatKrw and formatTotalHours", () => {
  assert.equal(formatKrw(180000), "180,000원");
  assert.equal(formatTotalHours(6, 60), "6시간");
  assert.equal(formatTotalHours(5, 45), "3시간 45분");
  assert.equal(formatTotalHours(1, 30), "30분");
});
