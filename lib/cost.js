// Owner: role 3 (부가 기능). Shared by server and browser.
const ok = (n) => typeof n === 'number' && Number.isFinite(n);

export function calcCost({ attendees, hourlyWage, durationMin } = {}) {
  if (!ok(attendees) || !Number.isInteger(attendees) || attendees < 1) throw new RangeError('참석자 수는 1 이상의 정수여야 합니다.');
  if (!ok(hourlyWage) || hourlyWage < 0) throw new RangeError('평균 시급은 0 이상의 숫자여야 합니다.');
  if (!ok(durationMin) || durationMin < 1) throw new RangeError('회의 시간은 1분 이상이어야 합니다.');
  const perPerson = (hourlyWage * durationMin) / 60;
  // 합계는 반올림 전 값으로 계산해 1인당 반올림 오차가 쌓이지 않게 한다.
  return { totalKrw: Math.round(attendees * perPerson), perPersonKrw: Math.round(perPerson) };
}
