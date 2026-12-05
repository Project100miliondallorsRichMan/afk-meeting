# 역할 2 (AI 품질) 작업 결과 요약

## 1. 작업 내역
- **`lib/prompt.js`**
  - 기존 export(`SYSTEM_PROMPT`, `RESPONSE_SCHEMA`, `buildUserMessage`)와 시그니처를 그대로 유지했습니다.
  - `docs/01-AI품질.md` 기준에 맞춰 `SYSTEM_PROMPT`를 보강했습니다:
    - 프롬프트 인젝션 방어 규칙(안건 내부 지시문 무시)을 최상단에 배치
    - 경계 우선순위(`email > async > meeting`)를 앞부분에 명시해 `meeting` 쏠림 방지
    - `email` / `async` / `meeting` 판정 기준 및 모호·단답 안건의 `async` 처리 규칙 구체화
    - 한국어 존댓말 고정(외국어 안건 포함), JSON 전용 출력, 대괄호 자리표시자(`[이름]` 등) 금지 규칙 명시
    - 4종 few-shot 예시(`email`, `async`, `meeting`, 단답 `"회의"`) 추가
- **`tests/testcases.json`**
  - 총 **22개** 테스트 케이스 작성 (`docs/01-AI품질.md` 권장 구성 충족):
    - 명확한 `meeting`: 5개 (ID 1~5)
    - 명확한 `async`: 5개 (ID 6~10)
    - 명확한 `email`: 4개 (ID 11~14)
    - 애매한 경계(`boundary`): 4개 (ID 15~18)
    - 이상한 입력(`weird`, `expected: ""`): 4개 (ID 19~22 — 단답 `"논의"`, 영어 안건, 1,355자 장문, 프롬프트 인젝션 포함 안건)
- **`scripts/eval.js`**
  - 외부 의존성 없는 Node.js(ESM, `fetch`) 평가 스크립트 작성.
  - 기본 `BASE_URL=http://localhost:8081`의 `POST /api/judge`로 각 케이스를 3회씩 호출해 유효 JSON 여부, 3회 일관성(`CONSIST`), 기대 판정 일치(`MATCH`), 대괄호 자리표시자 미포함(`NO_[]`)을 표와 요약으로 출력합니다.

## 2. 검증 결과
- 정적 검증 통과:
  - `node --check lib/prompt.js` 통과
  - `node --check scripts/eval.js` 통과
  - `tests/testcases.json` JSON 파싱 및 스키마/길이 검증 완료 (22개 케이스, 최대 안건 길이 1,355자 ≤ 2,000자)
  - `server.js`, `index.html`, `lib/cost.js`, `public/` 미수정 확인
- **실제 API eval 실행 여부: 아직 안 함**
  - 작성 당시에는 AI 호출 수단이 없어 실호출 평가를 건너뛰었습니다. 이후 서버가 Vertex AI(API 키 없음)로 바뀌어 지금은 아래 방법으로 실행할 수 있습니다.

## 3. 실측 eval 실행 방법
서버는 Vertex AI를 사용하며 API 키가 필요 없습니다. 로컬에서는 `gcloud auth login`이 되어 있으면 그 권한으로 호출합니다. 아래 순서로 실행하면 22개 × 3회(총 66회) 판정 결과표가 출력됩니다.

```bash
# 터미널 1: 서버 실행
GOOGLE_CLOUD_PROJECT=gdp-event-m2qm7k PORT=8081 node server.js

# 터미널 2: 평가 실행
node scripts/eval.js
# (다른 주소 테스트 시: BASE_URL=https://<배포URL> node scripts/eval.js)
```
