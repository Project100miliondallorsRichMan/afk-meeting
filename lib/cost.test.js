import test from 'node:test';
import assert from 'node:assert/strict';
import { calcCost } from './cost.js';

test('6명, 30,000원, 60분 → 180,000원', () => {
  assert.deepEqual(calcCost({ attendees: 6, hourlyWage: 30000, durationMin: 60 }), { totalKrw: 180000, perPersonKrw: 30000 });
});
test('시급 0 → 0원', () => {
  assert.deepEqual(calcCost({ attendees: 1, hourlyWage: 0, durationMin: 30 }), { totalKrw: 0, perPersonKrw: 0 });
});
test('소수점 반올림: 7명, 25,000원, 45분', () => {
  // 1인당 18,750 / 합계 131,250
  assert.deepEqual(calcCost({ attendees: 7, hourlyWage: 25000, durationMin: 45 }), { totalKrw: 131250, perPersonKrw: 18750 });
  // 1인당 8,333.33 → 8,333, 합계 24,999.99 → 25,000
  assert.deepEqual(calcCost({ attendees: 3, hourlyWage: 10000, durationMin: 50 }), { totalKrw: 25000, perPersonKrw: 8333 });
});
test('잘못된 입력은 한국어 오류', () => {
  const bad = [
    { attendees: 0, hourlyWage: 1, durationMin: 1 },
    { attendees: -1, hourlyWage: 1, durationMin: 1 },
    { attendees: 1.5, hourlyWage: 1, durationMin: 1 },
    { attendees: '3', hourlyWage: 1, durationMin: 1 },
    { attendees: 1, hourlyWage: -1, durationMin: 1 },
    { attendees: 1, hourlyWage: NaN, durationMin: 1 },
    { attendees: 1, hourlyWage: 1, durationMin: 0 },
    { attendees: 1, hourlyWage: 1, durationMin: Infinity },
    {},
  ];
  for (const b of bad) assert.throws(() => calcCost(b), (e) => /[가-힣]/.test(e.message));
});
