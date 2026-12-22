/** data/ 에 쌓인 타석으로 화면용 JSON(public/data)을 만든다. npm run dev·build 때 자동으로 실행된다. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Batter, Detail, Fixture, Index, Kind, Match, Pa, PaRow, Schedule, Season, Side, Summary } from "../src/lib/types.ts";
import { hitChance, type Count } from "../src/lib/hit.ts";
import { cellOf, classify, form, line, notes, rolling, short, streaks, WINDOW } from "../src/lib/stats.ts";
import { buildPitchers } from "./build-pitchers.ts";
import { DATA, dates, finder, loadDay, loadFixtures, loadOfficial, loadPitchers, loadPlayers, seasons } from "./store.ts";

const OUT = join(DATA, "..", "public", "data");
const players = loadPlayers(), find = finder(players);
const all = seasons().filter((s) => dates(s).length);
const season = all.at(-1)!, use = all.slice(-2);

interface Log { pas: Pa[]; seasons: string[]; team: string; rbi: number }
const logs = new Map<string, Log>();
const missing = new Set<string>();
let since = "", through = "";
for (const s of use) for (const date of dates(s)) {
  const day = loadDay(date);
  for (const id of Object.keys(day).sort()) {
    const g = day[id];
    if (s === season && g.pa.length) { through = date; since ||= date; }
    const get = (side: 0 | 1, name: string) => {
      const team = side ? g.home : g.away, pid = find(s, team, name);
      if (!pid) { missing.add(`${s} ${team} ${name}`); return null; }
      const l = logs.get(pid) ?? { pas: [], seasons: [], team, rbi: 0 };
      logs.set(pid, l);
      l.team = team;
      return l;
    };
    for (const [inn, side, name, pitcher, text, bases, outs, pitches, speed, type] of g.pa) {
      const l = get(side, name);
      if (!l) continue;
      l.pas.push({ date, game: id, opp: side ? g.away : g.home, home: !!side, inn, pitcher, kind: classify(text), text, bases, outs, pitches, speed, type });
      l.seasons.push(s);
    }
    if (s === season) for (const r of g.box) { const l = r[6] ? get(r[0], r[1]) : null; if (l) l.rbi += r[6]; }
  }
}

// ── 선발 라인업과 투수 ────────────────────────────────────────────────────
const pitchers = loadPitchers(), fixtures = loadFixtures();
const handOf = (team: string, name: string) => pitchers[`${team}|${name}`]?.hand ?? null;
/** 타석 순서로 되짚은 선발 라인업. 첫 타석 전에 교체된 선발은 교체 선수로 잡힌다 */
const starters = (pa: PaRow[], side: 0 | 1) => {
  const slot: string[] = [];
  pa.filter((r) => r[1] === side).forEach((r, i) => { slot[i % 9] ??= r[2]; });
  return slot;
};
const lastLineup = new Map<string, { date: string; names: string[] }[]>();
for (const date of dates(season)) for (const g of Object.values(loadDay(date))) for (const side of [0, 1] as const) {
  const names = starters(g.pa, side), team = side ? g.home : g.away;
  if (names.length === 9) lastLineup.set(team, [...(lastLineup.get(team) ?? []), { date, names }]);
}
const now9 = new Map<string, string[]>();
for (const [t, l] of lastLineup) now9.set(t, l.at(-1)!.names);
for (const d of Object.keys(fixtures).sort()) for (const f of fixtures[d]) f.lineup.forEach((l, i) => { if (l) now9.set(i ? f.home : f.away, l); });
const isL = (x: Pa) => handOf(x.opp, x.pitcher) === "L", isR = (x: Pa) => ["R", "U"].includes(handOf(x.opp, x.pitcher) ?? "");
const kindsOf = (l: Pa[]) => l.map((x) => x.kind);

const cells = (l: Pa[]) => l.slice(-WINDOW).map((x) => cellOf(x.text));
const lately = (l: Pa[]) => l.slice(-4).map((x) => short(x.text));

/** 팀별로 가장 최근에 같은 상대와 이어서 치른 경기들 */
const series: Index["series"] = {}, ended = new Set<string>();
for (const date of [...dates(season)].reverse()) for (const g of Object.values(loadDay(date))) for (const [t, opp] of [[g.away, g.home], [g.home, g.away]]) {
  if (ended.has(t)) continue;
  const s = (series[t] ??= { opp, from: date, to: date });
  if (s.opp !== opp || Date.parse(s.from) - Date.parse(date) > 3 * 864e5) ended.add(t);
  else s.from = date;
}
const weekFrom = new Date(Date.parse(through) - 6 * 864e5).toISOString().slice(0, 10);

const official = loadOfficial(season);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "players"), { recursive: true });
const list: Summary[] = [];
for (const [id, l] of logs) {
  const start = l.seasons.indexOf(season);
  if (start < 0) continue;
  const now = l.pas.slice(start), kinds = l.pas.map((p) => p.kind), nowKinds = kinds.slice(start);
  const strip = nowKinds.slice(-WINDOW), recent = line(strip), t = line(nowKinds);
  const before = line(kinds.slice(0, kinds.length - strip.length));
  // 공식 시즌 성적 파일이 있으면 그 값을, 없으면 쌓인 타석으로 계산한 값을 쓴다
  const mine: Season = { avg: t.avg, obp: t.obp, slg: t.slg, ops: t.ops, h: t.h, hr: t.hr, rbi: l.rbi };
  const p = players[id], sr = series[l.team];
  list.push({
    week: line(kindsOf(now.filter((x) => x.date >= weekFrom))), series: line(kindsOf(now.filter((x) => x.date >= sr.from && x.opp === sr.opp))),
    strip: cells(now), lately: lately(now), streaks: streaks(now),
    id, name: p.name, no: p.no, pos: p.pos, team: l.team, season: official[id] ?? mine, recent, order: (now9.get(l.team)?.indexOf(p.name) ?? -1) + 1 || null,
    from: now[now.length - strip.length].date, last: now[now.length - 1].date,
    form: strip.length === WINDOW ? form(kinds) : null, pa: now.length,
  });
  const roll = rolling(nowKinds);
  // 경기마다 마지막 타석 기준의 값만 남긴다
  const curve = roll.map((v, i): [string, number] => [now[i + WINDOW - 1].date, +v.toFixed(3)]).filter((x, i, a) => a[i + 1]?.[0] !== x[0]);
  const detail: Detail = { pas: now.slice(-50).reverse(), before, curve, notes: notes(before, recent), vsL: line(kindsOf(l.pas.filter(isL))), vsR: line(kindsOf(l.pas.filter(isR))) };
  writeFileSync(join(OUT, "players", `${id}.json`), JSON.stringify(detail));
}
const hasPage = buildPitchers({ out: OUT, season, series, weekFrom, find, players, pitchers });
// ── 경기 화면 ─────────────────────────────────────────────────────────────
const isHit = (x: Pa) => ["1B", "2B", "3B", "HR"].includes(x.kind);
const count = (l: Pa[]): Count => ({ h: l.filter(isHit).length, pa: l.length });
const seen = new Map<string, { league: Count; pitcher: Map<string, Count> }>();
/** 그 날짜 전까지의 리그 전체와 투수별 피안타 */
function countsBefore(date: string) {
  const old = seen.get(date);
  if (old) return old;
  const league = { h: 0, pa: 0 }, pitcher = new Map<string, Count>();
  for (const l of logs.values()) for (const x of l.pas) {
    if (x.date >= date) break;
    const k = `${x.opp}|${x.pitcher}`, c = pitcher.get(k) ?? { h: 0, pa: 0 }, y = isHit(x) ? 1 : 0;
    c.h += y; c.pa++; league.h += y; league.pa++;
    pitcher.set(k, c);
  }
  seen.set(date, { league, pitcher });
  return { league, pitcher };
}
function side(date: string, team: string, opp: string, sp: string, names: string[] | null, confirmed: boolean): Side {
  const hand = sp ? handOf(opp, sp) : null;
  const seasonStart = `${season}-01-01`;
  const recents: Kind[] = [], hands: Kind[] = [];
  const base = countsBefore(date);
  const faced = sp ? base.pitcher.get(`${opp}|${sp}`) ?? { h: 0, pa: 0 } : null;
  const batters = (names ?? []).map((name, i): Batter => {
    const id = find(season, team, name) ?? null, past = (id && logs.get(id)?.pas.filter((x) => x.date < date)) || [];
    const cur = past.filter((x) => x.date >= seasonStart), strip = kindsOf(cur).slice(-WINDOW);
    const vs = hand ? kindsOf(past.filter(hand === "L" ? isL : isR)) : [];
    recents.push(...strip); hands.push(...vs);
    return {
      id: id && list.some((p) => p.id === id) ? id : null, name, strip: cells(cur), lately: lately(cur), streaks: streaks(cur), ops: line(strip).ops, form: strip.length === WINDOW ? form(kindsOf(past)) : null,
      hit: faced ? hitChance(count(past), faced, base.league, i) : null,
      hand: hand ? line(vs) : null, sp: sp ? line(kindsOf(past.filter((x) => x.opp === opp && x.pitcher === sp))) : null,
    };
  });
  return { team, confirmed, batters, recent: line(recents), hand: line(hands), against: sp ? { name: sp, hand, id: hasPage(opp, sp) } : null };
}
const days: Schedule["days"] = [];
for (const date of [...new Set([...dates(season).slice(-3), ...Object.keys(fixtures)])].sort()) {
  const played = loadDay(date), plan = new Map((fixtures[date] ?? []).map((f) => [f.id, f]));
  const before = (team: string) => lastLineup.get(team)?.filter((x) => x.date < date).at(-1)?.names ?? null;
  const games = [...new Set([...Object.keys(played), ...plan.keys()])].map((id): Match => {
    const g = played[id], f: Partial<Fixture> = plan.get(id) ?? {}, away = g?.away ?? f.away!, home = g?.home ?? f.home!;
    const real = ([0, 1] as const).map((s) => { const l = g ? starters(g.pa, s) : []; return f.lineup?.[s] ?? (l.length === 9 ? l : null); });
    const first = (s: 0 | 1) => g?.pa.find((r) => r[1] === s)?.[3]; // 이 공격이 처음 만난 투수 = 상대 선발
    const spHome = first(0) ?? f.sp?.[1] ?? "", spAway = first(1) ?? f.sp?.[0] ?? "";
    return {
      id, time: f.time ?? "", state: g?.state === "종료" ? "종료" : f.state ?? g?.state ?? "예정",
      sides: [side(date, away, home, spHome, real[0] ?? before(away), !!real[0]), side(date, home, away, spAway, real[1] ?? before(home), !!real[1])],
    };
  });
  if (games.length) days.push({ date, games });
}
const schedule: Schedule = { days, since: dates(use[0])[0] };
writeFileSync(join(OUT, "games.json"), JSON.stringify(schedule));
const noHand = new Set([...logs.values()].flatMap((l) => l.pas.filter((x) => !handOf(x.opp, x.pitcher)).map((x) => `${x.opp} ${x.pitcher}`)));
if (noHand.size) console.log(`던지는 손을 모르는 투수 ${noHand.size}명: ${[...noHand].slice(0, 5).join(", ")}`);

const index: Index = { season: +season, since, through, weekFrom, series, players: list };
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));
console.log(`${season} 시즌 ${list.length}명, ${through}까지${missing.size ? `, ID 없는 선수 ${missing.size}명: ${[...missing].slice(0, 5).join(", ")}` : ""}`);
