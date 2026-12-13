// 제타 채팅 iframe 안에서 동작한다.
// 메시지가 바뀌고 1초 동안 조용하면(답변 출력이 끝났다고 보고) 캐릭터 답변끼리 비교해
// 비슷한 답변에 표시를 달고, 패널에 몇 번째 답변부터 비슷해졌는지 보여 준다.
// 제타의 버튼(재생성·마법봉)은 대신 누르지 않는다. 대화 내용은 밖으로 보내지 않는다.
(() => {
  const { SEL, readMessages, scoreReplies, firstFlaggedInLatestRun } = window.ZRW;

  // 민감도별 기준값(임시). 실제 대화의 점수 분포를 보고 정한다.
  const LEVELS = { 느슨: 0.6, 보통: 0.5, 엄격: 0.4 };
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

  // 캐릭터 답변만 골라 앞 답변 3개와 비교한다.
  function analyze() {
    const ai = collect().filter((m) => m.role === 'ai');
    const scores = scoreReplies(ai.map((m) => m.text), { window: 3 });
    const threshold = LEVELS[settings.level];
    return { ai, scores, threshold, start: firstFlaggedInLatestRun(scores, threshold) };
  }

  // 화면에 그려진 메시지 줄에 표시를 단다. 글자는 CSS(::after)로 그린다.
  function mark({ ai, scores, threshold }) {
    const byKey = new Map(ai.map((m, i) => [m.key, scores[i]]));
    for (const el of document.querySelectorAll(SEL.item)) {
      const s = byKey.get(el.dataset.key);
      if (s && s.score >= threshold) {
        el.dataset.zrwLabel = `반복 의심 · ${s.index - s.matchIndex}개 전 답변과 ${Math.round(s.score * 100)}%`;
      } else {
        delete el.dataset.zrwLabel;
      }
    }
  }

  function jumpTo(key) {
    const el = document.querySelector(`[data-key="${key}"]`);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return Boolean(el);
  }

  // 패널: 접으면 상태 한 줄, 펼치면 안내·민감도·답변별 점수.
  const panel = document.createElement('div');
  panel.className = 'zrw-panel';
  let open = false;

  function render(result) {
    const { ai, scores, threshold, start } = result;
    const flagged = start >= 0;
    const status = flagged
      ? `⚠ ${ai[start].index + 1}번째 메시지부터 앞 답변과 비슷해요`
      : `✓ 반복 없음 (답변 ${ai.length}개)`;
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
    if (!open) return;

    const body = document.createElement('div');
    body.className = 'zrw-body';
    if (flagged) {
      const tip = document.createElement('p');
      tip.textContent = '재생성(↻)이나 마법봉으로 방향을 바꿔 보세요. 버튼은 직접 눌러 주세요.';
      const go = document.createElement('button');
      go.textContent = '그 답변으로 이동';
      go.addEventListener('click', () => {
        if (!jumpTo(ai[start].key)) go.textContent = '위로 스크롤하면 보여요';
      });
      body.append(tip, go);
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
      li.addEventListener('click', () => jumpTo(m.key));
      list.append(li);
    });
    body.append(list);

    // 개발용: 기준값을 정하려고 점수만 복사한다(대화 글은 넣지 않는다).
    // all = 답변 전체 비교, narration = 행동 묘사(기울임)만 비교
    const copy = document.createElement('button');
    copy.textContent = '점수표 복사 (개발용)';
    copy.addEventListener('click', async () => {
      const narr = scoreReplies(ai.map((m) => m.narration || m.text), { window: 3 });
      const rows = ai.map((m, i) => ({
        n: m.index + 1,
        len: m.text.length,
        all: +scores[i].score.toFixed(3),
        allMatch: scores[i].matchIndex >= 0 ? ai[scores[i].matchIndex].index + 1 : null,
        narration: +narr[i].score.toFixed(3),
        narrationMatch: narr[i].matchIndex >= 0 ? ai[narr[i].matchIndex].index + 1 : null,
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
