// 제타 채팅 iframe 안에서 동작한다.
// 메시지가 바뀌고 1초 동안 조용하면(답변 출력이 끝났다고 보고) 캐릭터 답변끼리 비교해
// 비슷한 답변에 표시를 달고, 패널에 몇 번째 답변부터 비슷해졌는지 보여 준다.
// 되풀이된 문장을 짚어 마법봉에 붙여 넣을 지시문을 만들어 준다.
// 제타의 버튼(재생성·마법봉)은 대신 누르지 않는다. 대화 내용은 밖으로 보내지 않는다.
(() => {
  const { SEL, readMessages, scoreReplies, firstFlaggedInLatestRun, repeatedSentences } = window.ZRW;

  // 민감도별 기준값(임시). 2026-12-14 대화 하나(캐릭터 답변 89개)의 행동 묘사 점수에서
  // 중앙값 0.13, 상위 5% 0.29, 연달아 겹친 구간 0.32~0.44였다. 대화가 더 쌓이면 다시 본다.
  const LEVELS = { 느슨: 0.35, 보통: 0.3, 엄격: 0.25 };
  const settings = { level: '보통' };
  const storage = globalThis.chrome && chrome.storage && chrome.storage.sync;

  // 가상 스크롤로 화면에서 사라진 메시지도 기억해 둔다. key -> 메시지
  const seen = new Map();
  window.addEventListener('hashchange', () => seen.clear()); // 다른 대화방

  function collect() {
    for (const m of readMessages(document)) {
      seen.set(m.key, { key: m.key, index: m.index, role: m.role, text: m.text, narration: m.narration });
    }
    return [...seen.values()].sort((a, b) => a.index - b.index);
  }

  // 비교할 글: 행동 묘사(기울임)만. 묘사가 없는 답변은 답변 전체.
  // 같은 장면의 대사는 매번 달라도 행동 묘사가 되풀이되는 경우를 잡으려는 것이다.
  const compareText = (m) => m.narration || m.text;

  // 마법봉(한 줄 지시로 다시 쓰기)에 붙여 넣을 지시문.
  // 되풀이된 문장을 두 개까지, 25글자까지 줄여 넣는다. 지시문 길이 제한은 확인하지 못했다.
  const cut = (s) => (s.length > 25 ? `${s.slice(0, 25)}…` : s);
  function instruction(sentences) {
    if (!sentences.length) return '앞 답변들과 비슷한 행동 묘사는 피하고, 다른 행동과 반응으로 다시 써 줘.';
    const quoted = sentences.slice(0, 2).map((s) => `「${cut(s)}」`).join(', ');
    return `앞 답변에서 이미 나온 행동(${quoted})은 되풀이하지 말고, 다른 행동과 반응으로 다시 써 줘.`;
  }

  // 캐릭터 답변만 골라 앞 답변 3개와 비교한다.
  function analyze() {
    const ai = collect().filter((m) => m.role === 'ai');
    const scores = scoreReplies(ai.map(compareText), { window: 3 });
    const threshold = LEVELS[settings.level];
    return { ai, scores, threshold, start: firstFlaggedInLatestRun(scores, threshold) };
  }

  // 다시 생성하기 전의 마지막 답변과 그 점수.
  // 이용자가 제타의 재생성(↻)이나 마법봉 버튼을 누르는 순간 기억해 둔다.
  // 다시 생성한 답변은 같은 메시지 줄(data-key)에 들어온다(2026-12-14 ↻로 확인).
  let before = null; // { key, text, pct }
  document.addEventListener(
    'click',
    (e) => {
      if (!e.target.closest(SEL.regenerate)) return;
      const { ai, scores } = analyze();
      const last = ai.length - 1;
      if (last < 0) return;
      before = { key: ai[last].key, text: compareText(ai[last]), pct: Math.round(scores[last].score * 100) };
    },
    true,
  );

  // 화면에 그려진 메시지 줄에 표시를 단다. 글자는 CSS(::after)로 그린다.
  function mark({ ai, scores, threshold }) {
    const byKey = new Map(ai.map((m, i) => [m.key, scores[i]]));
    for (const el of document.querySelectorAll(SEL.item)) {
      const s = byKey.get(el.dataset.key);
      if (s && s.score >= threshold) {
        el.dataset.zrwLabel = `반복 징조 · ${s.index - s.matchIndex}개 전 답변과 ${Math.round(s.score * 100)}%`;
      } else {
        delete el.dataset.zrwLabel;
      }
    }
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const renderedRows = () =>
    [...document.querySelectorAll(SEL.item)].sort((a, b) => a.dataset.index - b.dataset.index);

  // 가상 스크롤이라 멀리 있는 메시지는 아직 그려지지 않았다.
  // 그려진 맨 위(아래) 줄을 화면 끝으로 보내 그 너머 줄이 그려지게 하고,
  // 대상이 나타날 때까지 되풀이한다. 더 나아가지 않으면 멈춘다.
  async function jumpTo(key, index) {
    let last = null;
    let stuck = 0;
    while (stuck < 5) {
      collect(); // 지나가는 메시지도 기억한다(판정은 1초 조용할 때만 돌기 때문)
      const target = document.querySelector(`[data-key="${key}"]`);
      if (target) {
        target.scrollIntoView({ block: 'center' });
        return true;
      }
      const rows = renderedRows();
      if (!rows.length) return false;
      const up = index < Number(rows[0].dataset.index);
      const edge = up ? rows[0] : rows[rows.length - 1];
      edge.scrollIntoView({ block: up ? 'end' : 'start' });
      stuck = edge.dataset.key === last ? stuck + 1 : 0;
      last = edge.dataset.key;
      await wait(150);
    }
    return false;
  }

  // 대화를 맨 처음부터 끝까지 한 번 지나가며 모든 메시지를 기억한다.
  async function scanAll() {
    await jumpTo('', -1); // 맨 위까지(없는 key라 끝에서 멈춘다)
    await jumpTo('', Infinity); // 맨 아래까지
    update();
  }

  // 패널: 접으면 상태 한 줄, 펼치면 안내·민감도·답변별 점수.
  const panel = document.createElement('div');
  panel.className = 'zrw-panel';
  let open = false;

  function render(result) {
    const { ai, scores, threshold, start } = result;
    const flagged = start >= 0;
    const past = scores.filter((s) => s.score >= threshold).length;
    const status = flagged
      ? `⚠ ${ai[start].index + 1}번째 메시지부터 앞 답변과 비슷해요`
      : `✓ 지금은 반복 없음 (답변 ${ai.length}개${past ? `, 지난 징조 ${past}곳` : ''})`;
    panel.classList.toggle('zrw-flagged', flagged);
    panel.replaceChildren();

    const head = document.createElement('button');
    head.className = 'zrw-head';
    head.textContent = status;
    head.addEventListener('click', () => {
      open = !open;
      render(result);
    });
    panel.append(head);

    // 마지막 답변이 다시 생성됐으면 전후 점수를 보여 준다. 패널을 접어도 보이게 머리 바로 아래에 둔다.
    const now = ai[ai.length - 1];
    if (before && now && now.key === before.key && compareText(now) !== before.text) {
      const after = document.createElement('p');
      after.className = 'zrw-after';
      after.textContent = `다시 생성 전 ${before.pct}% → 후 ${Math.round(scores[ai.length - 1].score * 100)}%`;
      panel.append(after);
    }
    if (!open) return;

    const body = document.createElement('div');
    body.className = 'zrw-body';
    if (flagged) {
      // 마지막 답변과, 그 답변이 가장 닮은 앞 답변을 문장 단위로 비교한다.
      const s = scores[ai.length - 1];
      const repeated = repeatedSentences(compareText(now), compareText(ai[s.matchIndex]));
      const what = document.createElement('p');
      what.textContent = repeated.length
        ? `${now.index + 1}번째 메시지에서 되풀이된 행동:`
        : '한 문장으로 짚기는 어렵지만 표현이 조금씩 겹쳐요.';
      const quotes = document.createElement('ul');
      quotes.className = 'zrw-quotes';
      for (const r of repeated) quotes.append(Object.assign(document.createElement('li'), { textContent: r }));

      const copyHint = document.createElement('button');
      copyHint.textContent = '마법봉 지시문 복사';
      copyHint.addEventListener('click', async () => {
        await navigator.clipboard.writeText(instruction(repeated));
        copyHint.textContent = '복사됨 · 마법봉에 붙여 넣어 주세요';
      });
      const tip = document.createElement('p');
      tip.textContent = '마지막 답변 아래 마법봉을 누르고 붙여 넣으면 다시 써 줘요. 버튼은 직접 눌러 주세요.';
      const go = document.createElement('button');
      go.textContent = '처음 비슷해진 답변으로 이동';
      go.addEventListener('click', () => jumpTo(ai[start].key, ai[start].index));
      body.append(what, quotes, copyHint, tip, go);
    }

    const level = document.createElement('select');
    for (const name of Object.keys(LEVELS)) level.add(new Option(`민감도: ${name}`, name, false, name === settings.level));
    level.addEventListener('change', () => {
      settings.level = level.value;
      if (storage) storage.set({ level: level.value });
      update();
    });
    body.append(level);

    const list = document.createElement('ol');
    ai.forEach((m, i) => {
      const li = document.createElement('li');
      const pct = Math.round(scores[i].score * 100);
      li.textContent = `${m.index + 1}번째 메시지 · ${pct}%`;
      if (scores[i].score >= threshold) li.className = 'zrw-hit';
      li.addEventListener('click', () => jumpTo(m.key, m.index));
      list.append(li);
    });
    body.append(list);

    const scan = document.createElement('button');
    scan.textContent = '대화 처음부터 훑기';
    scan.addEventListener('click', () => {
      scan.textContent = '훑는 중…';
      scanAll();
    });
    body.append(scan);

    // 개발용: 기준값을 정하려고 점수만 복사한다(대화 글은 넣지 않는다).
    // all = 답변 전체 비교, narration = 행동 묘사만 비교(지금 판정에 쓰는 것)
    const copy = document.createElement('button');
    copy.textContent = '점수표 복사 (개발용)';
    copy.addEventListener('click', async () => {
      const all = scoreReplies(ai.map((m) => m.text), { window: 3 });
      const at = (s) => (s.matchIndex >= 0 ? ai[s.matchIndex].index + 1 : null);
      const rows = ai.map((m, i) => ({
        n: m.index + 1,
        len: m.text.length,
        all: +all[i].score.toFixed(3),
        allMatch: at(all[i]),
        narration: +scores[i].score.toFixed(3),
        narrationMatch: at(scores[i]),
      }));
      await navigator.clipboard.writeText(JSON.stringify(rows));
      copy.textContent = '복사됨';
    });
    body.append(copy);
    panel.append(body);
  }

  function update() {
    if (!document.querySelector(SEL.log)) return panel.remove();
    if (!panel.isConnected) document.body.append(panel);
    const result = analyze();
    mark(result);
    render(result);
  }

  // 메시지가 바뀔 때마다 타이머를 다시 건다. 1초 동안 변화가 없으면 판정한다.
  let timer;
  new MutationObserver((mutations) => {
    if (mutations.every((m) => panel.contains(m.target))) return; // 패널 자신의 변화는 무시
    clearTimeout(timer);
    timer = setTimeout(update, 1000);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  if (storage) {
    storage.get({ level: settings.level }, (v) => {
      if (LEVELS[v.level]) settings.level = v.level;
      update();
    });
  } else {
    update();
  }
})();
