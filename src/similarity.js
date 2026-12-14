// 캐릭터 답변끼리 얼마나 비슷한지 계산하는 순수 함수 모음.
// 화면(DOM)을 전혀 모른다. 브라우저와 Node 테스트에서 같은 코드를 쓴다.
(function (root) {
  // 띄어쓰기와 문장부호를 지우고 글자·숫자만 남긴다.
  // "고개를 숙였다." 와 "고개를숙였다" 를 같은 글로 본다.
  function normalize(text) {
    return String(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  }

  // 두 글자씩 겹쳐 자른 조각의 집합. "고개를숙" -> {고개, 개를, 를숙}
  function bigrams(text) {
    const s = normalize(text);
    const set = new Set();
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
    return set;
  }

  // 두 글의 조각이 얼마나 겹치는지 0~1로 돌려준다(다이스 계수).
  // 1이면 띄어쓰기·문장부호를 빼고 같은 글이다.
  function similarity(a, b) {
    const A = bigrams(a);
    const B = bigrams(b);
    if (A.size === 0 || B.size === 0) return 0;
    let common = 0;
    for (const g of A) if (B.has(g)) common++;
    return (2 * common) / (A.size + B.size);
  }

  // 답변마다 바로 앞 답변 window개와 비교해 가장 비슷한 것을 고른다.
  // 결과: [{ index, matchIndex, score }]. 첫 답변과 너무 짧은 답변은 score 0.
  function scoreReplies(replies, { window = 3, minLength = 10 } = {}) {
    return replies.map((text, i) => {
      let best = { index: i, matchIndex: -1, score: 0 };
      if (normalize(text).length < minLength) return best;
      for (let j = Math.max(0, i - window); j < i; j++) {
        const score = similarity(text, replies[j]);
        if (score > best.score) best = { index: i, matchIndex: j, score };
      }
      return best;
    });
  }

  // 마지막 답변까지 이어지는 '비슷함' 구간이 몇 번째 답변부터 시작됐는지 찾는다.
  // 마지막 답변이 기준 아래면 -1.
  function firstFlaggedInLatestRun(scores, threshold) {
    let start = -1;
    for (let i = scores.length - 1; i >= 0 && scores[i].score >= threshold; i--) start = i;
    return start;
  }

  // 글을 문장으로 나눈다. 마침표·물음표·느낌표·말줄임표 뒤의 띄어쓰기나 줄바꿈에서 자른다.
  // 글자·숫자가 4개 미만인 조각("응.", "…")은 버린다.
  function splitSentences(text) {
    return String(text)
      .split(/(?<=[.!?…])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => normalize(s).length >= 4);
  }

  // 지금 답변의 문장 가운데, 앞 답변의 어느 문장과 min 이상 비슷한 것만 고른다.
  // 점수만으로는 무엇이 되풀이됐는지 알 수 없어서, 이용자에게 그 문장을 보여 주려는 것이다.
  function repeatedSentences(current, previous, { min = 0.5 } = {}) {
    const prev = splitSentences(previous);
    return splitSentences(current).filter((s) => prev.some((p) => similarity(s, p) >= min));
  }

  const api = {
    normalize,
    bigrams,
    similarity,
    scoreReplies,
    firstFlaggedInLatestRun,
    splitSentences,
    repeatedSentences,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ZRW = Object.assign(root.ZRW || {}, api);
})(globalThis);
