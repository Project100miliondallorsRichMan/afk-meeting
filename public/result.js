// Owner: role 3 (부가 기능). 모델 출력은 모두 textContent/value 로만 넣는다 (XSS 방지).
import { buildShareUrl } from './share.js';

const BADGE = {
  meeting: { text: '회의 필요', bg: '#fde8e8', fg: '#9b1c1c', icon: '●' },
  async: { text: '비동기로 대체', bg: '#e1f0ff', fg: '#1e429f', icon: '◆' },
  email: { text: '메일로 대체', bg: '#e3f6e8', fg: '#03543f', icon: '■' },
};
const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;

function h(tag, props = {}, text) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  if (text != null) e.textContent = text;
  return e;
}

export function renderResult(el, data) {
  const b = BADGE[data.verdict] || BADGE.meeting;
  const card = h('div', { className: 'rc-card' });
  card.style.cssText = 'border:1px solid #d0d7de;border-radius:12px;padding:1rem 1.25rem;display:grid;gap:.75rem;';

  const badge = h('span', { className: 'rc-badge' }, `${b.icon} ${b.text}`);
  badge.style.cssText = `justify-self:start;padding:.25rem .75rem;border-radius:999px;font-weight:700;background:${b.bg};color:${b.fg};`;

  const cost = h('p', { className: 'rc-cost' }, `이 회의 비용: ${won(data.cost.totalKrw)} (1인당 ${won(data.cost.perPersonKrw)})`);
  cost.style.cssText = 'margin:0;font-size:1.1rem;font-weight:600;';

  const reason = h('p', { className: 'reason' }, data.reason);
  reason.style.margin = '0';

  const draft = h('textarea', { className: 'rc-draft', readOnly: true, rows: 8, value: data.draft });
  draft.setAttribute('aria-label', '대체 메시지 초안');
  draft.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;padding:.5rem;';

  const btn = h('button', { type: 'button' }, '초안 복사');
  const status = h('span', { className: 'rc-status' });
  status.setAttribute('role', 'status');
  status.style.cssText = 'margin-left:.75rem;color:#03543f;';
  const row = h('div');
  row.append(btn, status);

  let timer;
  const flash = (msg, ms) => {
    status.textContent = msg;
    clearTimeout(timer);
    if (ms) timer = setTimeout(() => { status.textContent = ''; }, ms);
  };
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(data.draft);
      status.style.color = '#03543f';
      flash('복사됨', 2000);
    } catch {
      draft.focus();
      draft.select();
      status.style.color = '#9b1c1c';
      flash('자동 복사가 막혀 있어요. 선택된 초안을 직접 복사해 주세요.');
    }
  };

  card.append(badge, cost);
  if (data.verdict !== 'meeting') {
    const save = h('p', { className: 'rc-save' }, `회의를 줄이면 약 ${won(data.cost.totalKrw)}을 아낄 수 있어요 (추정)`);
    save.style.cssText = 'margin:0;padding:.5rem .75rem;border-radius:8px;background:#fff8e1;font-weight:700;';
    card.append(save);
  }
  // 공유 링크: 결과 JSON 을 URL 해시에 담는다. 초안 복사와 상태 표시를 따로 둔다.
  const linkBtn = h('button', { type: 'button' }, '링크 복사');
  const linkStatus = h('span', { className: 'rc-link-status' });
  linkStatus.setAttribute('role', 'status');
  linkStatus.style.cssText = 'margin-left:.75rem;color:#03543f;';
  const linkBox = h('input', { className: 'rc-link', type: 'text', readOnly: true, hidden: true });
  linkBox.setAttribute('aria-label', '공유 링크');
  linkBox.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;padding:.5rem;margin-top:.5rem;';
  const linkRow = h('div');
  linkRow.append(linkBtn, linkStatus, linkBox);

  let linkTimer;
  const linkFlash = (msg, ms) => {
    linkStatus.textContent = msg;
    clearTimeout(linkTimer);
    if (ms) linkTimer = setTimeout(() => { linkStatus.textContent = ''; }, ms);
  };
  linkBtn.onclick = async () => {
    let url;
    try {
      url = buildShareUrl(data, location.href);
    } catch {
      linkStatus.style.color = '#9b1c1c';
      linkFlash('이 결과는 링크로 만들 수 없어요.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      linkBox.hidden = true;
      linkStatus.style.color = '#03543f';
      linkFlash('복사됨', 2000);
    } catch {
      linkBox.value = url;
      linkBox.hidden = false;
      linkBox.focus();
      linkBox.select();
      linkStatus.style.color = '#9b1c1c';
      linkFlash('자동 복사가 막혀 있어요. 아래 링크를 직접 복사해 주세요.');
    }
  };

  card.append(reason, draft, row, linkRow);
  el.replaceChildren(card);
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
