// 실행: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalize,
  similarity,
  scoreReplies,
  firstFlaggedInLatestRun,
  splitSentences,
  repeatedSentences,
} = require('../src/similarity.js');

test('띄어쓰기와 문장부호를 지운다', () => {
  assert.equal(normalize('*시즈쿠가 고개를, 숙였다!*'), '시즈쿠가고개를숙였다');
});

test('띄어쓰기만 다른 글은 1', () => {
  assert.equal(similarity('고개를 깊이 숙였다.', '고개를깊이 숙였다'), 1);
});

test('전혀 다른 글은 낮다', () => {
  assert.ok(similarity('창밖으로 비가 쏟아졌다.', '그는 웃으며 커피를 건넸다.') < 0.2);
});

test('빈 글은 0', () => {
  assert.equal(similarity('', '무언가'), 0);
});

test('답변마다 앞선 답변 중 가장 비슷한 것을 고른다', () => {
  const replies = [
    '시즈쿠가 고개를 깊이 숙였다. 입술을 깨물었다.',
    '창밖으로 비가 쏟아졌다. 그는 우산을 찾았다.',
    '시즈쿠가 고개를 깊이 숙였다. 입술을 꽉 깨물었다.',
  ];
  const scores = scoreReplies(replies);
  assert.equal(scores[0].matchIndex, -1);
  assert.equal(scores[2].matchIndex, 0);
  assert.ok(scores[2].score > 0.8);
});

test('window 밖의 답변과는 비교하지 않는다', () => {
  const same = '시즈쿠가 고개를 깊이 숙였다. 입술을 깨물었다.';
  const replies = [same, '가가가가가가가가가가가가', '나나나나나나나나나나나나', same];
  assert.equal(scoreReplies(replies, { window: 2 })[3].matchIndex, -1);
  assert.equal(scoreReplies(replies, { window: 3 })[3].matchIndex, 0);
});

test('너무 짧은 답변은 판정하지 않는다', () => {
  assert.equal(scoreReplies(['응.', '응.'])[1].score, 0);
});

test('마지막까지 이어지는 비슷함 구간의 시작을 찾는다', () => {
  const scores = [0, 0.2, 0.7, 0.3, 0.6, 0.8].map((score, index) => ({ index, score }));
  assert.equal(firstFlaggedInLatestRun(scores, 0.5), 4);
  assert.equal(firstFlaggedInLatestRun(scores.slice(0, 4), 0.5), -1);
});

test('문장으로 나누고 너무 짧은 조각은 버린다', () => {
  assert.deepEqual(splitSentences('그녀가 고개를 숙였다. 응.\n창밖을 바라보았다…'), [
    '그녀가 고개를 숙였다.',
    '창밖을 바라보았다…',
  ]);
});

test('앞 답변과 겹친 문장만 고른다', () => {
  const current = '그녀가 고개를 깊이 숙였다. 창밖을 바라보았다.';
  const previous = '그녀는 고개를 깊이 숙였다. 입술을 꽉 깨물었다.';
  assert.deepEqual(repeatedSentences(current, previous), ['그녀가 고개를 깊이 숙였다.']);
});

test('겹친 문장이 없으면 빈 목록', () => {
  assert.deepEqual(repeatedSentences('창밖으로 비가 쏟아졌다.', '그는 웃으며 커피를 건넸다.'), []);
});
