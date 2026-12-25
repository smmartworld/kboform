// 개막 직후 예측. 팀이 5경기를 치르기 전에는 로테이션 기록이 없어 engine.js 를 쓸 수 없으므로,
// 시범경기에서 언제 얼마나 던졌는지로 개막 첫 다섯 경기의 선발을 추정한다.
//   node scripts/starter/opening.mjs 2027   → 그 시즌의 시범경기와 실제 개막 선발을 보태 다시 학습하고, 한 시즌씩 빼고 시험한 적중률을 함께 저장한다
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dayNum, teamGames } from '../../src/lib/engine.js';
import { TEAMS, loadGames, readJson } from './lib.mjs';

const root = new URL('../../', import.meta.url);
export const SLOTS = 5;
const RESTS = [3, 4, 5, 6, 7, 8, 10, 12, 14, Infinity];
export const FEATURES = [...RESTS.map((r) => `rest<=${r}`), 'max<9', 'max9', 'max12', 'max15', 'total', 'last', 'starts', 'other'];

/** 시범경기 등판 [날짜, 이름, 아웃 수, 선발 여부] → 투수별 요약. 2이닝 이상 던진 마지막 날을 기준으로 쉰 날을 센다 */
function summary(pre) {
  const m = new Map();
  for (const [date, name, outs, started] of pre) {
    const e = m.get(name) ?? { max: 0, total: 0, starts: 0, date: null, outs: 0 };
    e.max = Math.max(e.max, outs); e.total += outs; e.starts += started;
    if (outs >= 6 || !e.date) { e.date = date; e.outs = outs; }
    m.set(name, e);
  }
  return m;
}
function candidates(sum, day, used) {
  const out = [];
  for (const [name, e] of sum) {
    if ((e.max < 6 && !e.starts) || used.has(name)) continue;
    const rest = day - dayNum(e.date) - 1;
    out.push({ name, rest, x: [[RESTS.findIndex((r) => rest <= r), 1], [10 + (e.max < 9 ? 0 : e.max < 12 ? 1 : e.max < 15 ? 2 : 3), 1], [14, e.total / 9], [15, e.outs / 9], [16, e.starts]] });
  }
  out.push({ name: null, rest: null, x: [[17, 1]] }); // 시범경기에서 길게 던지지 않은 투수
  return out;
}
function softmax(c, w) {
  const s = c.map(({ x }) => x.reduce((t, [i, v]) => t + v * w[i], 0)), m = Math.max(...s), e = s.map((v) => Math.exp(v - m)), z = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / z);
}
function rng(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** slots: [{ day, fixed?: 이름 }] 개막 첫 다섯 경기. 이미 던졌거나 예고된 선발은 fixed. 반환: 경기마다 { pick, ranked } | null */
export function predictOpening(pre, slots, w, sims = 600) {
  const sum = summary(pre), rand = rng(7), tally = slots.map(() => new Map());
  const known = new Set(slots.map((s) => s.fixed).filter(Boolean));
  for (let s = 0; s < sims; s++) {
    const used = new Set(known);
    slots.forEach((slot, k) => {
      if (slot.fixed) return;
      const c = candidates(sum, slot.day, used), p = softmax(c, w);
      let r = rand(), i = 0;
      while (i < p.length - 1 && (r -= p[i]) > 0) i++;
      tally[k].set(c[i].name, (tally[k].get(c[i].name) ?? 0) + 1);
      if (c[i].name) used.add(c[i].name);
    });
  }
  const out = slots.map((slot, k) => (slot.fixed ? null : {
    pick: null,
    ranked: [...tally[k]].map(([name, n]) => ({ name, p: n / sims, ...(name && { date: sum.get(name).date, outs: sum.get(name).outs, rest: slot.day - dayNum(sum.get(name).date) - 1 }) })).sort((a, b) => b.p - a.p),
  }));
  // 확률이 높은 칸부터 채우고, 한 투수를 두 경기에 쓰지 않는다
  const used = new Set();
  const cells = out.flatMap((o, k) => (o ? o.ranked.filter((r) => r.name).map((r) => ({ k, r })) : [])).sort((a, b) => b.r.p - a.r.p);
  for (const { k, r } of cells) if (!out[k].pick && !used.has(r.name)) { out[k].pick = r.name; used.add(r.name); }
  return out;
}

const plain = (n) => n.replace(/\(.*\)$/, '');
/** 동명이인이 없으면 이름 뒤의 구분을 떼서 일정 쪽 이름과 맞춘다 */
const labels = (names) => (n) => (names.filter((m) => plain(m) === plain(n)).length > 1 ? n : plain(n));
const labeled = (l) => { const f = labels([...new Set(l.map((x) => x[1]))]); return l.map(([d, n, o, s]) => [d, f(n), o, s]); };
/** data/<시즌>/pre 에 쌓인 시범경기 투수 기록을 팀별로 모은다 */
export function springOf(season, until = '9999') {
  const dir = new URL(`data/${season}/pre/`, root), out = {};
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).sort()) {
    const date = f.slice(0, 10);
    if (date >= until) continue;
    for (const g of Object.values(JSON.parse(readFileSync(new URL(f, dir), 'utf8')))) {
      const seen = new Set();
      for (const [side, name, outs] of g.pit ?? []) {
        (out[side ? g.home : g.away] ??= []).push([date, name, outs, seen.has(side) ? 0 : 1]);
        seen.add(side);
      }
    }
  }
  return out;
}

/** 아직 5경기를 치르지 않은 팀의 개막 선발 추정. 시범경기가 모두 끝난 뒤부터 만든다. ids: { '팀|이름': { id } } */
export function opening(season, games, pre, today, weights, ids) {
  const first = games.filter((g) => g.status !== '취소').reduce((a, g) => (g.date < a ? g.date : a), '9999');
  if (!pre.length || pre.some((g) => g.status === '예정' && g.date >= today && g.date < first)) return {};
  const spring = springOf(season, first), out = {};
  for (const team of TEAMS) {
    const list = teamGames(games, team).filter((g) => g.status !== '취소').slice(0, SLOTS), l = spring[team] ?? [];
    if (list.length < SLOTS || list.every((g) => g.status === '종료') || new Set(l.map((x) => x[1])).size < 8) continue;
    const names = [...new Set(l.map((x) => x[1]))], label = labels(names);
    const r = predictOpening(labeled(l), list.map((g) => ({ day: g.day, fixed: g.sp ?? undefined })), weights);
    out[team] = {
      pids: Object.fromEntries(names.map((n) => [label(n), ids[`${team}|${n}`]?.id]).filter(([, id]) => id)),
      games: Object.fromEntries(list.map((g, k) => [g.id, r[k] && { pick: r[k].pick, ranked: r[k].ranked.filter((x) => x.p >= 0.02) }]).filter(([, x]) => x)),
    };
  }
  return out;
}

// ── 학습과 시험 ─────────────────────────────────────────────────────────────
function fit(samples, l2 = 3, iters = 400) {
  const n = FEATURES.length, w = Array(n).fill(0), m = Array(n).fill(0), v = Array(n).fill(0);
  for (let t = 1; t <= iters; t++) {
    const g = w.map((x) => x * l2);
    for (const { c, y } of samples) { const p = softmax(c, w); c.forEach(({ x }, i) => { const q = p[i] - (i === y ? 1 : 0); for (const [j, a] of x) g[j] += q * a; }); }
    for (let j = 0; j < n; j++) { m[j] = 0.9 * m[j] + 0.1 * g[j]; v[j] = 0.999 * v[j] + 0.001 * g[j] ** 2; w[j] -= (0.05 * (m[j] / (1 - 0.9 ** t))) / (Math.sqrt(v[j] / (1 - 0.999 ** t)) + 1e-8); }
  }
  return w.map((x) => Math.round(x * 1000) / 1000);
}
const samplesOf = (teams) => teams.flatMap(({ pre, open }) => {
  const sum = summary(pre);
  return open.slice(0, SLOTS).map(([date, name], k) => {
    const c = candidates(sum, dayNum(date), new Set(open.slice(0, k).map((x) => x[1]))), i = c.findIndex((x) => x.name === name);
    return { c, y: i < 0 ? c.length - 1 : i };
  });
});
export function backtest(all) {
  const slot = Array(SLOTS).fill(0), sure = { n: 0, hit: 0 };
  let n = 0;
  for (const year of Object.keys(all)) {
    const w = fit(samplesOf(Object.keys(all).filter((y) => y !== year).flatMap((y) => Object.values(all[y]))));
    for (const { pre, open } of Object.values(all[year])) {
      const five = open.slice(0, SLOTS), r = predictOpening(pre, five.map(([d]) => ({ day: dayNum(d) })), w, 400);
      n++;
      r.forEach((x, k) => { const ok = x.pick === five[k][1]; slot[k] += ok; if (x.ranked.find((y) => y.name === x.pick).p >= 0.5) { sure.n++; sure.hit += ok; } });
    }
  }
  return { bySlot: slot.map((x) => +(x / n).toFixed(3)), sure: +(sure.hit / sure.n).toFixed(3), teams: n };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const all = readJson('data/starter/opening_train.json'), year = process.argv[2];
  if (year) {
    const games = loadGames(+year).filter((g) => g.status !== '취소'), spring = springOf(+year, games.map((g) => g.date).sort()[0]);
    const teams = TEAMS.map((t) => [t, { pre: labeled(spring[t] ?? []), open: teamGames(games, t).filter((g) => g.sp).slice(0, SLOTS).map((g) => [g.date, g.sp]) }]).filter(([, x]) => x.pre.length && x.open.length === SLOTS);
    if (!teams.length) throw new Error(`${year} 시즌의 시범경기 기록이나 개막 선발이 없습니다`);
    all[year] = Object.fromEntries(teams);
    writeFileSync(new URL('data/starter/opening_train.json', root), JSON.stringify(all) + '\n');
  }
  const model = { seasons: Object.keys(all).map(Number), weights: fit(samplesOf(Object.values(all).flatMap((t) => Object.values(t)))), accuracy: backtest(all) };
  writeFileSync(new URL('data/starter/opening.json', root), JSON.stringify(model) + '\n');
  console.log(model);
}
