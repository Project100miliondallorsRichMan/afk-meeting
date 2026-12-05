import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { calcCost } from './lib/cost.js';
import { SYSTEM_PROMPT, RESPONSE_SCHEMA, buildUserMessage } from './lib/prompt.js';

const ROOT = import.meta.dirname;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';
const PROJECT = process.env.GOOGLE_CLOUD_PROJECT;
const LOCATION = process.env.VERTEX_LOCATION || 'global';
const VERDICTS = new Set(['meeting', 'async', 'email']);
// Whitelist instead of a static dir: no path traversal possible.
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/lib/cost.js': ['lib/cost.js', 'text/javascript; charset=utf-8'],
  '/public/api.js': ['public/api.js', 'text/javascript; charset=utf-8'],
  '/public/result.js': ['public/result.js', 'text/javascript; charset=utf-8'],
  '/public/share.js': ['public/share.js', 'text/javascript; charset=utf-8'],
};

export function validate(b) {
  if (!b || typeof b !== 'object') return '요청 형식이 올바르지 않습니다.';
  if (typeof b.agenda !== 'string' || !b.agenda.trim()) return '회의 안건을 입력해 주세요.';
  if (b.agenda.length > 2000) return '회의 안건은 2,000자 이하로 입력해 주세요.';
  if (!Number.isInteger(b.attendees) || b.attendees < 1) return '참석자 수는 1 이상의 정수로 입력해 주세요.';
  if (typeof b.hourlyWage !== 'number' || !Number.isFinite(b.hourlyWage) || b.hourlyWage < 0) return '평균 시급은 0 이상의 숫자로 입력해 주세요.';
  if (typeof b.durationMin !== 'number' || !Number.isFinite(b.durationMin) || b.durationMin < 1) return '회의 시간은 1분 이상으로 입력해 주세요.';
  return null;
}

let cachedToken = { value: '', exp: 0 };
// Cloud Run: service account token from the metadata server. Local: gcloud login.
async function accessToken() {
  if (process.env.GOOGLE_ACCESS_TOKEN) return process.env.GOOGLE_ACCESS_TOKEN;
  if (Date.now() < cachedToken.exp) return cachedToken.value;
  try {
    const r = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(2000),
    });
    if (!r.ok) throw new Error(`metadata ${r.status}`);
    const t = await r.json();
    cachedToken = { value: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000 };
  } catch {
    const { stdout } = await promisify(execFile)('gcloud', ['auth', 'print-access-token']);
    cachedToken = { value: stdout.trim(), exp: Date.now() + 30 * 60 * 1000 };
  }
  return cachedToken.value;
}

async function askGemini(input) {
  if (!PROJECT) throw new Error('GOOGLE_CLOUD_PROJECT is not set');
  const host = LOCATION === 'global' ? 'aiplatform.googleapis.com' : `${LOCATION}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await accessToken()}` },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: buildUserMessage(input) }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const text = (await res.json()).candidates?.[0]?.content?.parts?.[0]?.text;
  const out = JSON.parse(text);
  if (!VERDICTS.has(out.verdict) || typeof out.reason !== 'string' || typeof out.draft !== 'string') {
    throw new Error(`Bad model output: ${text?.slice(0, 300)}`);
  }
  return { verdict: out.verdict, reason: out.reason, draft: out.draft };
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 20000) throw new Error('too large');
  }
  return JSON.parse(raw);
}

export const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  try {
    if (req.method === 'GET' && path === '/healthz') {
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && path === '/api/judge') {
      let body;
      try { body = await readJson(req); } catch { return send(res, 400, { error: '요청 형식이 올바르지 않습니다.' }); }
      const err = validate(body);
      if (err) return send(res, 400, { error: err });
      const ai = await askGemini(body);
      return send(res, 200, { ...ai, cost: calcCost(body) });
    }
    if (req.method === 'GET' && STATIC[path]) {
      const [file, type] = STATIC[path];
      return send(res, 200, await readFile(join(ROOT, file)), type);
    }
    send(res, 404, { error: '페이지를 찾을 수 없습니다.' });
  } catch (e) {
    console.error(e);
    send(res, 502, { error: '판정 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.' });
  }
});

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT) || 8080;
  server.listen(port, () => console.log(`http://localhost:${port}`));
}
