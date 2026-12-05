import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:8081').replace(/\/+$/, '');
const RUNS = Number(process.env.RUNS) || 3;
const VALID_VERDICTS = new Set(['meeting', 'async', 'email']);
const BRACKET_RE = /\[[^\]\n]{1,30}\]/;

const casesPath = join(import.meta.dirname, '..', 'tests', 'testcases.json');
const cases = JSON.parse(await readFile(casesPath, 'utf8'));

async function callJudge(tc) {
  const res = await fetch(`${BASE_URL}/api/judge`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      agenda: tc.agenda,
      attendees: tc.attendees,
      hourlyWage: tc.hourlyWage,
      durationMin: tc.durationMin,
    }),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, status: res.status, error: `invalid JSON: ${text.slice(0, 100)}` };
  }
  const valid =
    res.status === 200 &&
    json &&
    VALID_VERDICTS.has(json.verdict) &&
    typeof json.reason === 'string' &&
    json.reason.trim().length > 0 &&
    typeof json.draft === 'string' &&
    json.draft.trim().length > 0 &&
    json.cost &&
    typeof json.cost.totalKrw === 'number';
  if (!valid) {
    return { ok: false, status: res.status, error: json?.error || text.slice(0, 120) };
  }
  return {
    ok: true,
    verdict: json.verdict,
    reason: json.reason,
    draft: json.draft,
    hasPlaceholder: BRACKET_RE.test(json.draft),
  };
}

function pad(str, len) {
  const s = String(str);
  return s.length >= len ? s.slice(0, len) : s + ' '.repeat(len - s.length);
}

const rows = [];
for (const tc of cases) {
  const results = [];
  for (let i = 0; i < RUNS; i++) {
    try {
      results.push(await callJudge(tc));
    } catch (err) {
      results.push({ ok: false, error: err.message });
    }
  }

  const allValid = results.every((r) => r.ok);
  const verdicts = results.map((r) => (r.ok ? r.verdict : 'ERR'));
  const consistent = allValid && new Set(verdicts).size === 1;
  const expected = tc.expected || '-';
  const matched = tc.expected
    ? allValid && verdicts.every((v) => v === tc.expected)
    : allValid;
  const noPlaceholder = allValid && results.every((r) => !r.hasPlaceholder);

  rows.push({
    id: tc.id,
    category: tc.category || (tc.expected ? 'clear' : 'weird'),
    expected,
    verdicts: verdicts.join('/'),
    consistent,
    matched,
    allValid,
    noPlaceholder,
    sampleReason: results.find((r) => r.ok)?.reason || results[0]?.error || '',
  });
}

console.log(`Target: ${BASE_URL}/api/judge (cases=${cases.length}, runs=${RUNS})\n`);
const header = [
  pad('ID', 4),
  pad('CAT', 10),
  pad('EXP', 8),
  pad('RUNS (x3)', 26),
  pad('CONSIST', 8),
  pad('MATCH', 7),
  pad('NO_[]', 6),
].join(' | ');
console.log(header);
console.log('-'.repeat(header.length));

for (const r of rows) {
  console.log(
    [
      pad(r.id, 4),
      pad(r.category, 10),
      pad(r.expected, 8),
      pad(r.verdicts, 26),
      pad(r.consistent ? 'OK' : 'DIFF', 8),
      pad(r.matched ? 'PASS' : 'FAIL', 7),
      pad(r.noPlaceholder ? 'OK' : 'WARN', 6),
    ].join(' | '),
  );
}

const totalValid = rows.filter((r) => r.allValid).length;
const clearRows = rows.filter((r) => ['meeting', 'async', 'email'].includes(r.category));
const clearPass = clearRows.filter((r) => r.matched).length;
const boundaryRows = rows.filter((r) => r.category === 'boundary');
const boundaryConsistent = boundaryRows.filter((r) => r.consistent).length;
const weirdRows = rows.filter((r) => r.category === 'weird');
const weirdValid = weirdRows.filter((r) => r.allValid).length;
const placeholderClean = rows.filter((r) => r.noPlaceholder).length;

console.log('\nSummary:');
console.log(`- Valid JSON (all ${RUNS} runs): ${totalValid}/${rows.length}`);
console.log(`- Clear cases exact match (3/3): ${clearPass}/${clearRows.length}`);
console.log(`- Boundary cases consistent (3/3): ${boundaryConsistent}/${boundaryRows.length}`);
console.log(`- Weird inputs valid JSON (3/3): ${weirdValid}/${weirdRows.length}`);
console.log(`- Draft without [...] placeholder: ${placeholderClean}/${rows.length}`);

if (totalValid !== rows.length || clearPass !== clearRows.length || boundaryConsistent !== boundaryRows.length) {
  process.exitCode = 1;
}
