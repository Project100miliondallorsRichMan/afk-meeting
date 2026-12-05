import test from "node:test";
import assert from "node:assert/strict";
import {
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

test("calculateMeetingCost: 음수, 0명, NaN은 오류 발생", () => {
  assert.throws(() =>
    calculateMeetingCost({ attendees: 0, hourlyWage: 30000, durationMin: 60 })
  );
  assert.throws(() =>
    calculateMeetingCost({ attendees: 3, hourlyWage: -100, durationMin: 60 })
  );
  assert.throws(() =>
    calculateMeetingCost({
      attendees: Number.NaN,
      hourlyWage: 30000,
      durationMin: 60,
    })
  );
});

test("validateJudgeInput: 정상 입력 통과", () => {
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
});

test("validateJudgeInput: 빈 안건, 2000자 초과, 소수 참석자, 음수 시급, 0분 거부", () => {
  assert.equal(
    validateJudgeInput({
      agenda: "   ",
      attendees: 3,
      hourlyWage: 30000,
      durationMin: 30,
    }).ok,
    false
  );
  assert.equal(
    validateJudgeInput({
      agenda: "가".repeat(2001),
      attendees: 3,
      hourlyWage: 30000,
      durationMin: 30,
    }).ok,
    false
  );
  assert.equal(
    validateJudgeInput({
      agenda: "테스트",
      attendees: 2.5,
      hourlyWage: 30000,
      durationMin: 30,
    }).ok,
    false
  );
  assert.equal(
    validateJudgeInput({
      agenda: "테스트",
      attendees: 2,
      hourlyWage: -1,
      durationMin: 30,
    }).ok,
    false
  );
  assert.equal(
    validateJudgeInput({
      agenda: "테스트",
      attendees: 2,
      hourlyWage: 30000,
      durationMin: 0,
    }).ok,
    false
  );
  assert.equal(
    validateJudgeInput({
      agenda: "테스트",
      attendees: "abc",
      hourlyWage: 30000,
      durationMin: 30,
    }).ok,
    false
  );
});

test("formatKrw and formatTotalHours", () => {
  assert.equal(formatKrw(180000), "180,000원");
  assert.equal(formatTotalHours(6, 60), "6시간");
  assert.equal(formatTotalHours(5, 45), "3시간 45분");
  assert.equal(formatTotalHours(1, 30), "30분");
});
