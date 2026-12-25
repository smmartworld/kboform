import test from 'node:test';
import assert from 'node:assert/strict';
import { dayNum } from '../../src/lib/engine.js';
import { predictOpening } from './opening.mjs';
import { readJson } from './lib.mjs';

const { weights } = readJson('data/starter/opening.json');
const pre = [['가', 15], ['나', 15], ['다', 15], ['라', 12], ['마', 12]].flatMap(([n, o], i) => [[`2027-03-1${i}`, n, 9, 1], [`2027-03-${14 + i}`, n, o, 1]]).concat([['2027-03-18', '구원', 3, 0]]);
const slots = ['2027-03-20', '2027-03-21', '2027-03-23', '2027-03-24', '2027-03-25'].map((d) => ({ day: dayNum(d) }));
test('개막 다섯 경기에 서로 다른 선발을 하나씩 세운다', () => {
  const picks = predictOpening(pre, slots, weights).map((x) => x.pick);
  assert.equal(new Set(picks).size, 5);
  assert.ok(!picks.includes('구원'));
});
test('이미 예고된 선발은 다른 경기 후보에서 빠진다', () => {
  const r = predictOpening(pre, slots.map((s, i) => (i ? s : { ...s, fixed: '나' })), weights);
  assert.equal(r[0], null);
  assert.ok(r.slice(1).every((x) => x.ranked.every((y) => y.name !== '나')));
});
