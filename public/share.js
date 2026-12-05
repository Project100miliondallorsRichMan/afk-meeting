// Owner: role 3 (부가 기능). DB 없이 결과 JSON을 URL 해시(#r=...)에 담는다.
// UTF-8 → base64url 이라 한글이 깨지지 않는다. 브라우저와 Node(테스트) 양쪽에서 동작한다.
const VERDICTS = new Set(['meeting', 'async', 'email']);
const PREFIX = '#r=';
const MAX_LEN = 20000; // 비정상적으로 긴 해시는 디코딩하지 않는다.

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const amount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

// 결과 카드에 필요한 필드만 골라 형식을 확인한다. 맞지 않으면 null.
function pick(d) {
  if (!d || typeof d !== 'object') return null;
  if (!VERDICTS.has(d.verdict) || typeof d.reason !== 'string' || typeof d.draft !== 'string') return null;
  if (!d.cost || !amount(d.cost.totalKrw) || !amount(d.cost.perPersonKrw)) return null;
  return {
    verdict: d.verdict,
    reason: d.reason,
    cost: { totalKrw: d.cost.totalKrw, perPersonKrw: d.cost.perPersonKrw },
    draft: d.draft,
  };
}

export function encodeResult(data) {
  const clean = pick(data);
  if (!clean) throw new TypeError('공유할 수 없는 결과 형식입니다.');
  return toBase64Url(new TextEncoder().encode(JSON.stringify(clean)));
}

// 깨졌거나 형식이 다르면 예외 대신 null 을 돌려준다.
export function decodeResult(str) {
  if (typeof str !== 'string' || !str || str.length > MAX_LEN || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(str));
    return pick(JSON.parse(json));
  } catch {
    return null;
  }
}

// href 의 기존 해시는 버리고 #r=... 를 붙인다.
export function buildShareUrl(data, href) {
  return `${href.split('#')[0]}${PREFIX}${encodeResult(data)}`;
}

// location.hash 를 해석한다. { status: 'none' } | { status: 'ok', data } | { status: 'invalid' }
export function readShareHash(hash) {
  if (typeof hash !== 'string' || !hash.startsWith(PREFIX)) return { status: 'none' };
  const data = decodeResult(hash.slice(PREFIX.length));
  return data ? { status: 'ok', data } : { status: 'invalid' };
}
