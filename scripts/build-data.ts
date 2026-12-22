/** data/ 에 쌓인 타석으로 화면용 JSON(public/data)을 만든다. npm run dev·build 때 자동으로 실행된다. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Detail, Index, Pa, Season, Summary } from "../src/lib/types.ts";
import { classify, form, line, notes, rolling, WINDOW } from "../src/lib/stats.ts";
import { DATA, dates, finder, loadDay, loadOfficial, loadPlayers, seasons } from "./store.ts";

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
  const p = players[id];
  list.push({
    id, name: p.name, no: p.no, pos: p.pos, team: l.team, season: official[id] ?? mine, recent, strip,
    from: now[now.length - strip.length].date, last: now[now.length - 1].date,
    form: strip.length === WINDOW ? form(kinds) : null, pa: now.length,
  });
  const roll = rolling(nowKinds);
  // 경기마다 마지막 타석 기준의 값만 남긴다
  const curve = roll.map((v, i): [string, number] => [now[i + WINDOW - 1].date, +v.toFixed(3)]).filter((x, i, a) => a[i + 1]?.[0] !== x[0]);
  const detail: Detail = { pas: now.slice(-50).reverse(), last50: line(nowKinds.slice(-50)), before, curve, notes: notes(before, recent) };
  writeFileSync(join(OUT, "players", `${id}.json`), JSON.stringify(detail));
}
const index: Index = { season: +season, since, through, players: list };
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));
console.log(`${season} 시즌 ${list.length}명, ${through}까지${missing.size ? `, ID 없는 선수 ${missing.size}명: ${[...missing].slice(0, 5).join(", ")}` : ""}`);
