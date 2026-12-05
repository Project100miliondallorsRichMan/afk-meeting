import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Must be set before server.js reads them at import time.
process.env.GOOGLE_CLOUD_PROJECT = 'test-project';
process.env.GOOGLE_ACCESS_TOKEN = 'fake-test-token';
const { server } = await import('../server.js');

const origFetch = globalThis.fetch;

let baseUrl = '';
let geminiHandler = null;

function geminiJsonResponse(payload, status = 200) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

describe('server HTTP API', () => {
  before(async () => {
    globalThis.fetch = async (url, init) => {
      const target = typeof url === 'string' ? url : url?.url || String(url);
      if (target.startsWith('https://aiplatform.googleapis.com/v1/projects/test-project/')) {
        assert.equal(init.headers.authorization, 'Bearer fake-test-token');
        if (!geminiHandler) throw new Error('unexpected Gemini call');
        return geminiHandler(target, init);
      }
      return origFetch(url, init);
    };

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    globalThis.fetch = origFetch;
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /healthz returns 200 { ok: true }', async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  });

  it('POST /api/judge returns 200 with verdict and calculated cost', async () => {
    geminiHandler = async () =>
      geminiJsonResponse({
        verdict: 'async',
        reason: '진행 상황 공유는 비동기로 처리해도 충분합니다.',
        draft: '안녕하세요, 오늘 오후 5시까지 스레드에 진행 상황을 남겨 주세요.',
      });

    const res = await fetch(`${baseUrl}/api/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        agenda: '주간 진행 상황 공유',
        attendees: 6,
        hourlyWage: 30000,
        durationMin: 60,
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.verdict, 'async');
    assert.equal(body.reason, '진행 상황 공유는 비동기로 처리해도 충분합니다.');
    assert.equal(body.draft, '안녕하세요, 오늘 오후 5시까지 스레드에 진행 상황을 남겨 주세요.');
    assert.deepEqual(body.cost, { totalKrw: 180000, perPersonKrw: 30000 });
  });

  it('POST /api/judge returns 400 for empty agenda', async () => {
    const res = await fetch(`${baseUrl}/api/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        agenda: '   ',
        attendees: 3,
        hourlyWage: 30000,
        durationMin: 30,
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
  });

  it('POST /api/judge returns 400 for 2001-char agenda', async () => {
    const res = await fetch(`${baseUrl}/api/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        agenda: '가'.repeat(2001),
        attendees: 3,
        hourlyWage: 30000,
        durationMin: 30,
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
  });

  it('POST /api/judge returns 400 for 0 attendees', async () => {
    const res = await fetch(`${baseUrl}/api/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        agenda: '안건',
        attendees: 0,
        hourlyWage: 30000,
        durationMin: 30,
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
  });

  it('POST /api/judge returns 400 for invalid JSON', async () => {
    const res = await fetch(`${baseUrl}/api/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
  });

  it('POST /api/judge returns 502 when Gemini returns an HTTP error', async () => {
    geminiHandler = async () => new Response('upstream error', { status: 500 });

    const res = await fetch(`${baseUrl}/api/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        agenda: '일정 조율',
        attendees: 4,
        hourlyWage: 30000,
        durationMin: 30,
      }),
    });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
  });

  it('POST /api/judge returns 502 when Gemini returns an invalid verdict', async () => {
    geminiHandler = async () =>
      geminiJsonResponse({
        verdict: 'slack',
        reason: '잘못된 판정값입니다.',
        draft: '초안입니다.',
      });

    const res = await fetch(`${baseUrl}/api/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        agenda: '일정 조율',
        attendees: 4,
        hourlyWage: 30000,
        durationMin: 30,
      }),
    });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
  });

  it('GET /public/share.js is served as JavaScript', async () => {
    const res = await fetch(`${baseUrl}/public/share.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /javascript/);
    assert.match(await res.text(), /export function decodeResult/);
  });

  it('GET /public/api.js is served as text/javascript', async () => {
    const res = await fetch(`${baseUrl}/public/api.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/javascript/);
    assert.match(await res.text(), /export async function requestJudge/);
  });

  it('returns 404 for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/not-found`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
  });
});
