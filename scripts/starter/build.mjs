// data/ 의 원본을 화면이 읽는 public/data/starter/*.json 으로 바꾼다.   node scripts/starter/build.mjs
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { applyChanges, offRoster, isoDay, dayNum } from '../../src/lib/engine.js';
import { TEAMS, readJson, loadGames, loadRoster, separate } from './lib.mjs';
import { evaluate } from './evaluate.mjs';
import { replay } from './replay.mjs';
import { opening } from './opening.mjs';

const root = new URL('../../', import.meta.url);
mkdirSync(new URL('public/data/starter/', root), { recursive: true });
const file = (p) => new URL(p, root);
const csv = (p) => {
  if (!existsSync(file(p))) return [];
  const [head, ...rows] = new TextDecoder().decode(readFileSync(file(p))).trim().split(/\r?\n/).map((l) => l.split(','));
  return rows.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
};
const num = (v) => (v === '' || v === undefined ? null : +v);
const model = readJson('data/starter/model.json'), openingModel = readJson('data/starter/opening.json'), ids = readJson('data/pitchers.json');
// 비시즌에 화면을 체험할 때 되돌아가는 날
const REPLAY_DAY = '2026-08-19';
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

const line = (r, s) => {
  const o = {};
  for (const k of ['sp', 'pid', 'ip']) if (r[`${s}_${k}`]) o[k] = r[`${s}_${k}`];
  for (const k of ['np', 'tbf', 'h', 'bb', 'er', 'k', 'hr']) if (r[`${s}_${k}`]) o[k] = +r[`${s}_${k}`];
  return o;
};

/** 내용이 같으면 파일을 건드리지 않는다 (불필요한 커밋과 배포 방지) */
function write(path, data) {
  const next = JSON.stringify(data) + '\n';
  if (existsSync(file(path)) && readFileSync(file(path), 'utf8') === next) return false;
  writeFileSync(file(path), next);
  return true;
}

const seasons = readdirSync(file('data/starter/')).map((f) => f.match(/^games_(\d{4})\.csv$/)?.[1]).filter(Boolean).map(Number).sort();
const overrides = csv('data/starter/overrides.csv');

const load = (p) => separate(csv(p)).map((r) => ({
  id: r.id, date: r.date, no: +r.no || 0, time: r.time, venue: r.venue, away: r.away, home: r.home, status: r.status,
  as: num(r.as), hs: num(r.hs), a: line(r, 'a'), h: line(r, 'h'),
}));
for (const season of seasons) {
  const games = load(`data/starter/games_${season}.csv`);
  // 시범경기는 달력과 경기 화면에만 쓰고, 기록 계산과 예측에는 넣지 않는다
  const pre = load(`data/starter/preseason_${season}.csv`).map((g) => ({ ...g, pre: true }));
  const roster = loadRoster(season);
  const last = Object.keys(roster).sort().pop();
  const off = {};
  // 시즌이 끝난 뒤에는 말소 정보가 의미 없다
  if (last && games.some((g) => g.status === '예정')) {
    for (const t of TEAMS) {
      off[t] = Object.fromEntries(Object.entries(offRoster(roster, t, dayNum(last))).map(([n, d]) => [n, isoDay(d)]));
    }
  }
  const changes = overrides.filter((o) => !o.date || o.date.startsWith(String(season)));
  let accuracy = null;
  if (season === model.trainedOn) {
    if (existsSync(file(`data/starter/accuracy_${season}.json`))) accuracy = readJson(`data/starter/accuracy_${season}.json`);
  } else if (games.filter((g) => g.status === '종료').length >= 50) {
    accuracy = { season, method: 'live', ...evaluate(loadGames(season), roster, () => model.weights, { compare: true }) };
  }
  write(`public/data/starter/season-${season}.json`, {
    season, games, pre, off, accuracy,
    rosterDate: last ?? null,
    changes, opening: opening(season, applyChanges(games, changes), pre, today, openingModel.weights, ids), openingAccuracy: openingModel.accuracy,
  });
}

write('public/data/starter/index.json', { seasons, weights: model.weights, updatedAt: new Date().toISOString() });
replay(REPLAY_DAY);
console.log(today, '선발 시즌', seasons.join(', '));
