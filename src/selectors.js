// 제타 채팅 화면(DOM)을 읽는 규칙을 이 파일 한곳에 모은다.
// 제타 화면이 바뀌어 익스텐션이 깨지면 여기만 고치면 된다.
// 근거: 2026-12-14 frame.pingpong.ai iframe 안을 probe.js로 요약한 결과.
(function (root) {
  const SEL = {
    // 메시지 목록. 화면에 보이는 15개 안팎만 그려진다(가상 스크롤).
    log: '[role="log"][aria-label="Chat messages"]',
    // 메시지 한 줄. data-index가 대화 순서, data-key가 메시지 고유값이다.
    item: '[data-key^="message-"]',
    // 마지막 캐릭터 답변은 재생성한 답변들을 옆으로 넘겨 보는 swiper 안에 있다.
    activeSlide: '.swiper-slide-active',
    // 말풍선 본문. 대사는 <p> 글자, 행동 묘사는 <p><em>(기울임)이다.
    bubble: '.chat',
    narration: 'em',
    // 내 메시지 줄은 오른쪽 정렬(ml-auto)이다. 캐릭터 답변 줄에는 없다.
    userRow: '.ml-auto.items-start',
    // 마지막 답변 아래 재생성(↻)·마법봉 버튼. 누르는 것은 이용자이고, 확장은 눌렸다는 것만 듣는다.
    regenerate: '[aria-label="Regenerate answers"], [aria-label="Regenerate with a request"]',
  };

  // 화면에 그려진 메시지를 대화 순서대로 읽는다.
  // 결과: [{ key, index, role: 'ai' | 'user', text, narration, el }]
  function readMessages(doc) {
    const log = doc.querySelector(SEL.log);
    if (!log) return [];
    return [...log.querySelectorAll(SEL.item)]
      .map((el) => {
        const scope = el.querySelector(SEL.activeSlide) || el;
        const bubble = scope.querySelector(SEL.bubble);
        if (!bubble) return null;
        return {
          key: el.dataset.key,
          index: Number(el.dataset.index),
          role: scope.querySelector(SEL.userRow) ? 'user' : 'ai',
          text: bubble.innerText.trim(),
          narration: [...bubble.querySelectorAll(SEL.narration)].map((e) => e.innerText.trim()).join('\n'),
          el,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.index - b.index);
  }

  const api = { SEL, readMessages };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ZRW = Object.assign(root.ZRW || {}, api);
})(globalThis);
