import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeResult, decodeResult, buildShareUrl, readShareHash } from '../public/share.js';

const sample = {
  verdict: 'async',
  reason: '진행 상황 공유는 비동기로 처리해도 충분합니다. 😀',
  cost: { totalKrw: 240000, perPersonKrw: 30000 },
  draft: '안녕하세요.\n오늘 오후 5시까지 스레드에 진행 상황을 남겨 주세요. <script>alert(1)</script> & "따옴표"',
};

test('한글·이모지·특수문자가 왕복 후에도 그대로', () => {
  assert.deepEqual(decodeResult(encodeResult(sample)), sample);
});

test('세 가지 verdict 모두 왕복', () => {
  for (const verdict of ['meeting', 'async', 'email']) {
    const d = { ...sample, verdict };
    assert.deepEqual(decodeResult(encodeResult(d)), d);
  }
});

test('base64url 문자만 쓴다 (+, /, = 없음)', () => {
  // 긴 초안으로 여러 바이트 패턴을 만든다.
  const enc = encodeResult({ ...sample, draft: '가나다라마바사?>~'.repeat(500) });
  assert.match(enc, /^[A-Za-z0-9_-]+$/);
});

test('카드에 필요 없는 필드는 버린다', () => {
  const out = decodeResult(encodeResult({ ...sample, extra: 'x', agenda: '비밀 안건' }));
  assert.deepEqual(Object.keys(out).sort(), ['cost', 'draft', 'reason', 'verdict']);
});

test('형식이 틀린 결과는 인코딩하지 않는다', () => {
  assert.throws(() => encodeResult({ ...sample, verdict: 'party' }), /[가-힣]/);
  assert.throws(() => encodeResult(null), /[가-힣]/);
});

test('깨진 값은 예외 없이 null', () => {
  const toB64Url = (s) => Buffer.from(s, 'utf8').toString('base64url');
  const bad = [
    '', '!!!', 'abc def', 'a', // 문자/길이 오류
    toB64Url('not json'),
    toB64Url(JSON.stringify({ ...sample, verdict: 'party' })),
    toB64Url(JSON.stringify({ ...sample, cost: { totalKrw: -1, perPersonKrw: 0 } })),
    toB64Url(JSON.stringify({ ...sample, cost: null })),
    toB64Url(JSON.stringify({ ...sample, draft: 3 })),
    toB64Url('[]'), toB64Url('null'),
    Buffer.from([0xff, 0xfe, 0xfd]).toString('base64url'), // 잘못된 UTF-8
    'A'.repeat(30000),
    undefined, null, 42,
  ];
  for (const b of bad) assert.equal(decodeResult(b), null, String(b).slice(0, 40));
});

test('Node Buffer 의 base64url 과 호환', () => {
  const enc = encodeResult(sample);
  assert.deepEqual(JSON.parse(Buffer.from(enc, 'base64url').toString('utf8')), sample);
});

test('buildShareUrl 은 기존 해시를 교체', () => {
  const url = buildShareUrl(sample, 'https://example.com/?a=1#r=old');
  assert.ok(url.startsWith('https://example.com/?a=1#r='));
  assert.equal(url.split('#').length, 2);
  assert.deepEqual(readShareHash(new URL(url).hash), { status: 'ok', data: sample });
});

test('readShareHash 상태 구분', () => {
  assert.deepEqual(readShareHash(''), { status: 'none' });
  assert.deepEqual(readShareHash('#top'), { status: 'none' });
  assert.deepEqual(readShareHash('#r='), { status: 'invalid' });
  assert.deepEqual(readShareHash('#r=%%%'), { status: 'invalid' });
});
