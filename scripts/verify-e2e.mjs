import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TEST_PORT || 3456);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ROOT = process.cwd();

async function waitForServer(timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok) return true;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function runTests() {
  // 1. Verify home page HTML renders without login and includes required labels
  console.log("1) Checking GET / HTML & exact button labels...");
  const homeRes = await fetch(BASE_URL);
  assert(homeRes.status === 200, `Expected 200 on /, got ${homeRes.status}`);
  const html = await homeRes.text();
  assert(html.includes("샘플 채우기"), "Missing exact button text: 샘플 채우기");
  assert(html.includes("판정하기"), "Missing exact button text: 판정하기");
  assert(html.includes("회의 안건"), "Missing input label: 회의 안건");
  assert(html.includes("참석자 수"), "Missing input label: 참석자 수");
  assert(html.includes("평균 시급"), "Missing input label: 평균 시급");
  assert(html.includes("회의 시간"), "Missing input label: 회의 시간");
  console.log("   ✅ Home page renders cleanly with all exact labels.");

  // 2. Verify validation errors return 400 with Korean error messages
  console.log("2) Checking POST /api/judge validation error handling...");
  const invalidCases = [
    { name: "empty agenda", body: { agenda: "   ", attendees: 3, hourlyWage: 30000, durationMin: 30 } },
    { name: "too long agenda", body: { agenda: "가".repeat(2001), attendees: 3, hourlyWage: 30000, durationMin: 30 } },
    { name: "zero attendees", body: { agenda: "테스트", attendees: 0, hourlyWage: 30000, durationMin: 30 } },
    { name: "decimal attendees", body: { agenda: "테스트", attendees: 2.5, hourlyWage: 30000, durationMin: 30 } },
    { name: "over max attendees", body: { agenda: "테스트", attendees: 1001, hourlyWage: 30000, durationMin: 30 } },
    { name: "negative wage", body: { agenda: "테스트", attendees: 3, hourlyWage: -1000, durationMin: 30 } },
    { name: "decimal wage", body: { agenda: "테스트", attendees: 3, hourlyWage: 30000.5, durationMin: 30 } },
    { name: "over max wage", body: { agenda: "테스트", attendees: 3, hourlyWage: 10000001, durationMin: 30 } },
    { name: "zero duration", body: { agenda: "테스트", attendees: 3, hourlyWage: 30000, durationMin: 0 } },
    { name: "decimal duration", body: { agenda: "테스트", attendees: 3, hourlyWage: 30000, durationMin: 30.5 } },
    { name: "over max duration", body: { agenda: "테스트", attendees: 3, hourlyWage: 30000, durationMin: 1441 } },
    { name: "non-numeric attendees", body: { agenda: "테스트", attendees: "abc", hourlyWage: 30000, durationMin: 30 } },
  ];

  for (const c of invalidCases) {
    const res = await fetch(`${BASE_URL}/api/judge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(c.body),
    });
    assert(res.status === 400, `[${c.name}] Expected 400, got ${res.status}`);
    const data = await res.json();
    assert(
      typeof data.error === "string" && /[가-힣]/.test(data.error),
      `[${c.name}] Expected Korean error string, got ${JSON.stringify(data)}`
    );
  }

  // Malformed JSON
  const badJsonRes = await fetch(`${BASE_URL}/api/judge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid json",
  });
  assert(badJsonRes.status === 400, `Malformed JSON expected 400, got ${badJsonRes.status}`);
  console.log("   ✅ All 8 invalid input cases returned 400 with Korean error messages.");

  // 3. Verify 5 real sample cases end-to-end against live /api/judge (01-AI품질.md 완료 기준!)
  console.log("3) Checking 5 real sample cases on live POST /api/judge...");
  const testcases = JSON.parse(
    fs.readFileSync(path.join(ROOT, "testcases.json"), "utf8")
  );
  const sampleIds = [1, 6, 11, 15, 22];
  const sampleResults = [];

  for (const id of sampleIds) {
    const tc = testcases.find((t) => t.id === id);
    const started = Date.now();
    const res = await fetch(`${BASE_URL}/api/judge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agenda: tc.agenda,
        attendees: tc.attendees,
        hourlyWage: tc.hourlyWage,
        durationMin: tc.durationMin,
      }),
    });
    const elapsedMs = Date.now() - started;
    assert(res.status === 200, `[Case #${id}] Expected 200, got ${res.status}`);
    const data = await res.json();

    assert(
      ["meeting", "async", "email"].includes(data.verdict),
      `[Case #${id}] Invalid verdict: ${data.verdict}`
    );
    if (tc.expected && tc.category.startsWith("clear_")) {
      assert(
        data.verdict === tc.expected,
        `[Case #${id}] Expected verdict ${tc.expected}, got ${data.verdict}`
      );
    }
    const expectedTotal = Math.round((tc.attendees * tc.hourlyWage * tc.durationMin) / 60);
    const expectedPerPerson = Math.round((tc.hourlyWage * tc.durationMin) / 60);
    assert(
      data.cost?.totalKrw === expectedTotal &&
        data.cost?.perPersonKrw === expectedPerPerson,
      `[Case #${id}] Cost mismatch: got ${JSON.stringify(data.cost)}, expected {totalKrw:${expectedTotal}, perPersonKrw:${expectedPerPerson}}`
    );
    assert(
      typeof data.reason === "string" && data.reason.trim().length > 0,
      `[Case #${id}] Empty reason`
    );
    assert(
      typeof data.draft === "string" &&
        data.draft.trim().length > 0 &&
        !/\[[^\]]{1,30}\]/.test(data.draft),
      `[Case #${id}] Invalid or placeholder draft: ${data.draft}`
    );
    assert(elapsedMs < 10000, `[Case #${id}] Slow response: ${elapsedMs}ms`);

    sampleResults.push({
      id,
      domain: tc.domain,
      expected: tc.expected || "(edge)",
      actual: data.verdict,
      cost: data.cost,
      elapsedMs,
    });
    console.log(
      `   ✅ Case #${id} (${tc.domain}): verdict=${data.verdict}, cost=${data.cost.totalKrw}원, ${elapsedMs}ms`
    );
  }

  console.log("\n🎉 All E2E verification checks passed!");
  console.log(JSON.stringify(sampleResults, null, 2));
}

async function main() {
  const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  server.stderr.on("data", (d) => {
    const msg = d.toString();
    if (msg.trim()) process.stderr.write(`[next] ${msg}`);
  });

  try {
    const ready = await waitForServer();
    if (!ready) {
      throw new Error("Next.js server failed to start in time.");
    }
    await runTests();
  } finally {
    server.kill("SIGTERM");
    setTimeout(() => {
      if (!server.killed) server.kill("SIGKILL");
    }, 2000).unref();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
