// 개발용 구조 확인 스크립트.
// 제타 채팅은 frame.pingpong.ai iframe 안에 그려진다. 그 안의 화면 구조를
// 글 내용 없이(태그, 클래스, data-* 속성, 글자 수만) 요약해 보여 준다.
// 화면 오른쪽 가운데 'ZRW 구조' 버튼을 누르면 요약이 나오고, 복사 버튼으로 옮길 수 있다.
// (iframe 윗부분은 바깥 페이지의 광고·헤더가 덮고 있어 위쪽에 두면 가려진다.)
(() => {
  if (window.top === window) return; // iframe 안에서만 동작

  const KEEP_ATTRS = ['role', 'aria-label', 'title', 'type', 'contenteditable', 'placeholder'];

  // 요소 하나를 글 내용 없이 설명한다.
  function describe(el) {
    const d = { tag: el.tagName.toLowerCase() };
    if (el.id) d.id = el.id;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean) : [];
    if (cls.length) d.cls = cls.slice(0, 6);
    for (const a of el.attributes) {
      if (a.name.startsWith('data-') || KEEP_ATTRS.includes(a.name)) {
        d.attrs = d.attrs || {};
        d.attrs[a.name] = a.value.slice(0, 40);
      }
    }
    if (getComputedStyle(el).fontStyle === 'italic') d.italic = true;
    const ownText = [...el.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join('')
      .trim();
    if (ownText) d.textLen = ownText.length; // 글 대신 길이만 남긴다
    return d;
  }

  // 요소 아래 구조를 정해진 깊이까지 펼친다.
  function skeleton(el, depth = 0) {
    const d = describe(el);
    const kids = [...el.children];
    if (!kids.length) return d;
    if (depth >= 7) {
      d.childCount = kids.length;
      return d;
    }
    d.children = kids.slice(0, 8).map((k) => skeleton(k, depth + 1));
    if (kids.length > 8) d.more = kids.length - 8;
    return d;
  }

  // body에서 요소까지의 경로
  function pathOf(el) {
    const parts = [];
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const d = describe(n);
      let s = d.tag;
      if (d.id) s += '#' + d.id;
      if (d.cls) s += '.' + d.cls.slice(0, 3).join('.');
      if (d.attrs) s += JSON.stringify(d.attrs);
      parts.unshift(s);
    }
    return parts;
  }

  // 글이 긴 자식을 가장 많이 가진 요소를 메시지 목록 후보로 본다.
  function findListCandidates() {
    const scored = [];
    for (const el of document.body.querySelectorAll('*')) {
      const n = [...el.children].filter((c) => (c.innerText || '').trim().length > 20).length;
      if (n >= 3) scored.push({ el, n });
    }
    scored.sort((a, b) => b.n - a.n);
    return scored.slice(0, 3);
  }

  function summarize() {
    const lists = findListCandidates().map(({ el, n }) => ({
      path: pathOf(el),
      childCount: el.children.length,
      longTextChildren: n,
      lastChildren: [...el.children].slice(-3).map((c) => skeleton(c)),
    }));
    const buttons = [...document.querySelectorAll('button, [role=button]')].slice(-30).map((b) => ({
      ...describe(b),
      path: pathOf(b).slice(-4),
    }));
    const inputs = [...document.querySelectorAll('textarea, input, [contenteditable=true]')].map(describe);
    return { origin: location.origin + location.pathname, lists, buttons, inputs };
  }

  // 화면에 버튼과 결과 상자를 붙인다.
  const btn = document.createElement('button');
  btn.textContent = 'ZRW 구조';
  btn.style.cssText =
    'position:fixed;top:50%;right:8px;z-index:2147483647;padding:6px 10px;' +
    'font:bold 13px sans-serif;background:#ffd400;color:#000;border:0;border-radius:6px;cursor:pointer';
  btn.addEventListener('click', () => {
    const box = document.createElement('div');
    box.style.cssText =
      'position:fixed;inset:120px 8px 8px 8px;z-index:2147483647;background:#fff;color:#000;' +
      'display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:8px;font:12px sans-serif';
    const area = document.createElement('textarea');
    area.style.cssText = 'flex:1;font:11px monospace';
    area.value = JSON.stringify(summarize());
    const copy = document.createElement('button');
    copy.textContent = '복사';
    copy.addEventListener('click', async () => {
      await navigator.clipboard.writeText(area.value);
      copy.textContent = '복사됨';
    });
    const close = document.createElement('button');
    close.textContent = '닫기';
    close.addEventListener('click', () => box.remove());
    box.append(area, copy, close);
    document.body.append(box);
  });
  // 앱이 화면을 다시 그리며 버튼을 지워도 1초마다 다시 붙인다.
  const attach = () => {
    if (!btn.isConnected) document.body.append(btn);
  };
  attach();
  setInterval(attach, 1000);
  console.log('[ZRW] probe loaded:', location.origin);
})();
