const ERR_NETWORK = '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
const ERR_TIMEOUT = '판정이 30초 넘게 걸리고 있어요. 잠시 후 다시 시도해 주세요.';
const ERR_BAD_RESPONSE = '판정 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.';
const ERR_FALLBACK = '판정에 실패했습니다. 다시 시도해 주세요.';

async function readJsonBody(res, isTimedOut) {
  if (typeof res.text === 'function') {
    let raw;
    try {
      raw = await res.text();
    } catch (err) {
      if (isTimedOut() || err?.name === 'AbortError') throw new Error(ERR_TIMEOUT);
      throw new Error(ERR_NETWORK);
    }
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(ERR_BAD_RESPONSE);
    }
  }

  try {
    return await res.json();
  } catch (err) {
    if (isTimedOut() || err?.name === 'AbortError') throw new Error(ERR_TIMEOUT);
    throw new Error(ERR_BAD_RESPONSE);
  }
}

/**
 * `/api/judge`에 판정 요청을 보내고, 실패 시 항상 한국어 안내 메시지의 Error를 던진다.
 */
export async function requestJudge(body, { fetchImpl = fetch, timeoutMs = 30000 } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let res;
  try {
    res = await fetchImpl('/api/judge', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (timedOut || err?.name === 'AbortError') {
      throw new Error(ERR_TIMEOUT);
    }
    throw new Error(ERR_NETWORK);
  }

  let data;
  try {
    data = await readJsonBody(res, () => timedOut);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const message = data && typeof data.error === 'string' && data.error.trim()
      ? data.error
      : ERR_FALLBACK;
    throw new Error(message);
  }

  return data;
}
