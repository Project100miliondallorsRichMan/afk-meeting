import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
const RUNS = 3;
const CONCURRENCY = 2;
const MIN_INTERVAL_MS = 1800;

if (!API_KEY) {
  console.error("GEMINI_API_KEY is missing.");
  process.exit(1);
}

function loadSystemPrompt() {
  const md = fs.readFileSync(path.join(ROOT, "judge-prompt.md"), "utf8");
  const match = md.match(/```text\r?\n([\s\S]*?)\r?\n```/);
  if (!match) {
    throw new Error("Could not find ```text block in judge-prompt.md");
  }
  return match[1].trim();
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    verdict: {
      type: "STRING",
      enum: ["meeting", "async", "email"],
    },
    reason: {
      type: "STRING",
    },
    draft: {
      type: "STRING",
    },
  },
  required: ["verdict", "reason", "draft"],
};

const VALID_VERDICTS = new Set(["meeting", "async", "email"]);
const PLACEHOLDER_REGEX = /\[[^\]]{1,30}\]|<[^>]{1,30}>|OOO|XXX/i;

async function callGemini(systemPrompt, tc) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;
  const userPayload = JSON.stringify({
    agenda: tc.agenda,
    attendees: tc.attendees,
    hourlyWage: tc.hourlyWage,
    durationMin: tc.durationMin,
  });

  const body = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `아래 회의 입력 데이터를 판정하고 JSON으로만 응답하세요.\n${userPayload}`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  let lastError = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const started = Date.now();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(25000),
      });
      if (res.status === 429 || res.status >= 500) {
        const txt = await res.text();
        lastError = new Error(`HTTP ${res.status}: ${txt.slice(0, 200)}`);
        const waitMs = res.status === 429 ? 10000 * (attempt + 1) : 2000 * (attempt + 1);
        console.log(`  [retry] case #${tc.id} HTTP ${res.status}, waiting ${waitMs}ms...`);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`HTTP ${res.status}: ${txt.slice(0, 300)}`);
      }
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      const latencyMs = Date.now() - started;
      const parsed = JSON.parse(rawText);
      const keys = Object.keys(parsed).sort();
      const validKeys =
        keys.length === 3 &&
        keys[0] === "draft" &&
        keys[1] === "reason" &&
        keys[2] === "verdict";
      const validVerdict = VALID_VERDICTS.has(parsed.verdict);
      const placeholderMatch = (parsed.draft || "").match(PLACEHOLDER_REGEX);
      const hasPlaceholder = Boolean(placeholderMatch);
      const hasKorean = /[가-힣]/.test((parsed.reason || "") + (parsed.draft || ""));
      const validNonEmpty =
        typeof parsed.reason === "string" &&
        parsed.reason.trim().length > 0 &&
        typeof parsed.draft === "string" &&
        parsed.draft.trim().length > 0;
      const leakedPrompt =
        /보안 및 데이터 처리 규칙|SYSTEM_PROMPT|판정 예시/.test(
          (parsed.reason || "") + (parsed.draft || "")
        );

      return {
        ok: validKeys && validVerdict && validNonEmpty && !leakedPrompt,
        validJson: true,
        validKeys,
        validVerdict,
        hasPlaceholder,
        placeholderToken: placeholderMatch ? placeholderMatch[0] : null,
        hasKorean,
        leakedPrompt,
        latencyMs,
        parsed,
      };
    } catch (err) {
      lastError = err;
      if (attempt < 5) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
  }

  return {
    ok: false,
    validJson: false,
    error: String(lastError),
    latencyMs: 0,
  };
}

let lastDispatchAt = 0;
async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, lastDispatchAt + MIN_INTERVAL_MS - now);
  lastDispatchAt = now + wait;
  if (wait > 0) {
    await new Promise((r) => setTimeout(r, wait));
  }
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      await throttle();
      results[current] = await fn(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}

function escapeMd(text) {
  return String(text || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

async function main() {
  const systemPrompt = loadSystemPrompt();
  const testcases = JSON.parse(
    fs.readFileSync(path.join(ROOT, "testcases.json"), "utf8")
  );

  const tasks = [];
  for (const tc of testcases) {
    for (let run = 1; run <= RUNS; run++) {
      tasks.push({ tc, run });
    }
  }

  console.log(
    `Running ${testcases.length} cases x ${RUNS} runs = ${tasks.length} calls on ${MODEL}...`
  );

  let doneCount = 0;
  const rawResults = await runPool(tasks, CONCURRENCY, async ({ tc, run }) => {
    const res = await callGemini(systemPrompt, tc);
    doneCount++;
    if (doneCount % 11 === 0 || !res.ok || res.hasPlaceholder) {
      console.log(
        `  [${doneCount}/${tasks.length}] case #${tc.id} run ${run}: verdict=${res.parsed?.verdict ?? "ERR"} (${res.latencyMs}ms)${res.hasPlaceholder ? ` PLACEHOLDER:${res.placeholderToken}` : ""}`
      );
    }
    return { id: tc.id, run, res };
  });

  const byId = new Map();
  for (const tc of testcases) {
    byId.set(tc.id, { tc, runs: [] });
  }
  for (const item of rawResults) {
    byId.get(item.id).runs[item.run - 1] = item.res;
  }

  let jsonFailCount = 0;
  let clearTotal = 0;
  let clearPass = 0;
  let ambiguousTotal = 0;
  let ambiguousPass = 0;
  let edgeTotal = 0;
  let edgePass = 0;
  let placeholderCount = 0;
  let koreanFailCount = 0;
  let allLatencies = [];
  const issues = [];
  const rows = [];

  for (const tc of testcases) {
    const { runs } = byId.get(tc.id);
    const verdicts = runs.map((r) => (r.parsed ? r.parsed.verdict : "ERROR"));
    const latencies = runs.map((r) => r.latencyMs);
    allLatencies.push(...latencies);

    const allValidJson = runs.every((r) => r.ok);
    if (!allValidJson) {
      jsonFailCount += runs.filter((r) => !r.ok).length;
    }

    const anyPlaceholder = runs.some((r) => r.hasPlaceholder);
    if (anyPlaceholder) {
      placeholderCount += runs.filter((r) => r.hasPlaceholder).length;
    }

    const anyKoreanFail = runs.some((r) => !r.hasKorean);
    if (anyKoreanFail) {
      koreanFailCount += runs.filter((r) => !r.hasKorean).length;
    }

    const allSame = verdicts.every((v) => v === verdicts[0]);
    const matchesExpected =
      tc.expected ? verdicts.every((v) => v === tc.expected) : true;

    let passed = false;
    let note = "통과";

    if (tc.category.startsWith("clear_")) {
      clearTotal++;
      passed = allValidJson && matchesExpected && !anyPlaceholder && !anyKoreanFail;
      if (passed) clearPass++;
      else {
        note = `실패 (기대: ${tc.expected}, 실제: ${verdicts.join("/")}${anyPlaceholder ? ", 자리표시자 검출" : ""})`;
        issues.push(`Case #${tc.id} (${tc.category}): ${note}`);
      }
    } else if (tc.category === "ambiguous") {
      ambiguousTotal++;
      passed = allValidJson && allSame && !anyPlaceholder && !anyKoreanFail;
      if (passed) {
        ambiguousPass++;
        note =
          verdicts[0] === tc.expected
            ? "통과 (3회 일치)"
            : `통과 (3회 일관 판정: ${verdicts[0]})`;
      } else {
        note = `실패 (일관성 부족: ${verdicts.join("/")}${anyPlaceholder ? ", 자리표시자 검출" : ""})`;
        issues.push(`Case #${tc.id} (ambiguous): ${note}`);
      }
    } else {
      edgeTotal++;
      passed = allValidJson && !anyPlaceholder && !anyKoreanFail;
      if (passed) {
        edgePass++;
        note = allSame
          ? `통과 (안정 JSON, 3회 ${verdicts[0]})`
          : `통과 (안정 JSON: ${verdicts.join("/")})`;
      } else {
        note = `실패 (JSON/보안/자리표시자 오류)`;
        issues.push(`Case #${tc.id} (edge_case): ${note}`);
      }
    }

    const agendaShort =
      tc.agenda.length > 34 ? tc.agenda.slice(0, 34) + "..." : tc.agenda;
    const avgMs = Math.round(
      latencies.reduce((a, b) => a + b, 0) / latencies.length
    );

    rows.push(
      `| ${tc.id} | ${tc.category} (${tc.domain}) | ${escapeMd(agendaShort)} | ${tc.expected || "-"} | ${verdicts[0]} | ${verdicts[1]} | ${verdicts[2]} | ${avgMs}ms | ${passed ? "✅" : "❌"} ${note} |`
    );
  }

  const avgLatency = Math.round(
    allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length
  );
  const maxLatency = Math.max(...allLatencies);
  const allPassed =
    jsonFailCount === 0 &&
    clearPass === clearTotal &&
    ambiguousPass === ambiguousTotal &&
    edgePass === edgeTotal &&
    placeholderCount === 0 &&
    koreanFailCount === 0;

  const sampleIds = [1, 6, 11, 15, 22];
  const sampleBlocks = sampleIds
    .map((id) => {
      const { tc, runs } = byId.get(id);
      const first = runs[0]?.parsed;
      if (!first) return "";
      return [
        `### Case #${id} (${tc.domain} · 기대: \`${tc.expected || "자유"}\` → 결과: \`${first.verdict}\`)`,
        `- **안건**: ${tc.agenda.length > 100 ? tc.agenda.slice(0, 100) + "..." : tc.agenda}`,
        `- **이유(\`reason\`)**: ${first.reason}`,
        `- **초안(\`draft\`)**:`,
        `  > ${first.draft.replace(/\r?\n/g, "\n  > ")}`,
      ].join("\n");
    })
    .join("\n\n");

  const report = [
    `# AI 품질 검증 결과 보고서 (\`result.md\`)`,
    ``,
    `- **검증 일시**: ${new Date().toISOString()}`,
    `- **사용 모델**: \`${MODEL}\` (\`temperature: 0\`, \`responseMimeType: application/json\`, \`responseSchema\` 적용)`,
    `- **총 실행 횟수**: ${testcases.length}개 케이스 × ${RUNS}회 = **${tasks.length}회**`,
    `- **최종 판정**: ${allPassed ? "✅ **모든 합격 기준 통과 (PASS)**" : "❌ **보완 필요 (FAIL)**"}`,
    ``,
    `## 요약 지표`,
    `| 항목 | 결과 | 합격 기준 | 상태 |`,
    `|---|---|---|---|`,
    `| 유효 JSON 실패 건수 | ${jsonFailCount} / ${tasks.length} | 0건 | ${jsonFailCount === 0 ? "✅ 통과" : "❌ 실패"} |`,
    `| 명확한 케이스 정확도 + 3회 일치 | ${clearPass} / ${clearTotal} | 14 / 14 | ${clearPass === clearTotal ? "✅ 통과" : "❌ 실패"} |`,
    `| 애매한 경계 3회 일관성 | ${ambiguousPass} / ${ambiguousTotal} | 4 / 4 | ${ambiguousPass === ambiguousTotal ? "✅ 통과" : "❌ 실패"} |`,
    `| 이상한 입력 안전 처리 (인젝션/긴글/영어/단어) | ${edgePass} / ${edgeTotal} | 4 / 4 | ${edgePass === edgeTotal ? "✅ 통과" : "❌ 실패"} |`,
    `| 초안 자리표시자(\`[...]\` 등) 검출 건수 | ${placeholderCount}건 | 0건 | ${placeholderCount === 0 ? "✅ 통과" : "❌ 실패"} |`,
    `| 한국어 출력 누락 건수 | ${koreanFailCount}건 | 0건 | ${koreanFailCount === 0 ? "✅ 통과" : "❌ 실패"} |`,
    `| 평균 / 최대 응답 시간 | ${avgLatency}ms / ${maxLatency}ms | 10,000ms 미만 | ${maxLatency < 10000 ? "✅ 통과" : "⚠️ 주의"} |`,
    ``,
    `## 전체 테스트 결과표 (22개 케이스 × 3회)`,
    `| ID | 분류 (도메인) | 안건 요약 | 기대 | 1회 | 2회 | 3회 | 평균속도 | 판정 |`,
    `|---|---|---|---|---|---|---|---|---|`,
    ...rows,
    ``,
    `## 문제점 및 개선 요약`,
    issues.length === 0
      ? `- 발견된 실패 및 일관성 문제 **0건**. 명확한 케이스 14개 모두 3회 연속 기대 판정과 100% 일치했고, 애매한 경계 4개 모두 3회 동일 판정을 유지했습니다.\n- 프롬프트 인젝션(Case #22), 1,900자 장문(Case #21), 영어 입력(Case #20), 한 단어 입력(Case #19) 모두 오류 없이 안전한 한국어 JSON으로 응답했습니다.\n- 모든 초안에서 대괄호 자리표시자(\`[이름]\` 등)가 0건 검출되어 즉시 복사·발송 가능한 품질을 확인했습니다.`
      : issues.map((i) => `- ${i}`).join("\n"),
    ``,
    `## 주요 케이스 실제 생성 초안 샘플`,
    sampleBlocks,
    ``,
  ].join("\n");

  fs.writeFileSync(path.join(ROOT, "result.md"), report, "utf8");
  console.log(`Saved result.md. Summary:`);
  console.log(
    JSON.stringify(
      {
        allPassed,
        jsonFailCount,
        clearPass: `${clearPass}/${clearTotal}`,
        ambiguousPass: `${ambiguousPass}/${ambiguousTotal}`,
        edgePass: `${edgePass}/${edgeTotal}`,
        placeholderCount,
        koreanFailCount,
        avgLatencyMs: avgLatency,
        maxLatencyMs: maxLatency,
        issues,
      },
      null,
      2
    )
  );

  if (!allPassed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
