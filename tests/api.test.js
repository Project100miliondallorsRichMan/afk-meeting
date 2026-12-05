import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJudge } from '../public/api.js';

const sampleBody = {
  agenda: '주간 진행 상황 공유',
  attendees: 5,
  hourlyWage: 30000,
  durationMin: 60,
};

test('성공 응답(200 JSON)이면 파싱된 JSON을 반환한다', async () => {
  const expected = {
    verdict: 'async',
    reason: '비동기로 공유해도 충분합니다.',
    cost: { totalKrw: 150000, perPersonKrw: 30000 },
    draft: '스레드에 진행 상황을 남겨 주세요.',
  };

  let captured = null;
  const fetchImpl = async (url, init) => {
    captured = { url, init };
    return new Response(JSON.stringify(expected), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const result = await requestJudge(sampleBody, { fetchImpl });
  assert.deepEqual(result, expected);
  assert.equal(captured.url, '/api/judge');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(captured.init.body), sampleBody);
  assert.ok(captured.init.signal instanceof AbortSignal);
});

test('네트워크 오류 시 한국어 안내 Error를 던진다', async () => {
  const fetchImpl = async () => {
    throw new TypeError('Failed to fetch');
  };

  await assert.rejects(
    () => requestJudge(sampleBody, { fetchImpl }),
    { message: '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.' },
  );
});

test('응답이 timeoutMs를 넘겨 중단되면 한국어 타임아웃 Error를 던진다', async () => {
  const fetchImpl = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      const err = new Error('The operation was aborted.');
      err.name = 'AbortError';
      reject(err);
    }, { once: true });
  });

  await assert.rejects(
    () => requestJudge(sampleBody, { fetchImpl, timeoutMs: 20 }),
    { message: '판정이 30초 넘게 걸리고 있어요. 잠시 후 다시 시도해 주세요.' },
  );
});

test('JSON이 아닌 HTML 응답이 오면 한국어 오류를 던진다', async () => {
  const fetchImpl = async () => new Response('<html><body>504 Gateway Timeout</body></html>', {
    status: 504,
    headers: { 'content-type': 'text/html' },
  });

  await assert.rejects(
    () => requestJudge(sampleBody, { fetchImpl }),
    { message: '판정 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.' },
  );
});

test('400 JSON 응답이면 error 필드를, 없으면 기본 한국어 오류를 던진다', async () => {
  const withError = async () => new Response(JSON.stringify({ error: '회의 안건을 입력해 주세요.' }), {
    status: 400,
    headers: { 'content-type': 'application/json' },
  });

  await assert.rejects(
    () => requestJudge(sampleBody, { fetchImpl: withError }),
    { message: '회의 안건을 입력해 주세요.' },
  );

  const withoutError = async () => new Response(JSON.stringify({}), {
    status: 400,
    headers: { 'content-type': 'application/json' },
  });

  await assert.rejects(
    () => requestJudge(sampleBody, { fetchImpl: withoutError }),
    { message: '판정에 실패했습니다. 다시 시도해 주세요.' },
  );
});
