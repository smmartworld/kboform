/** 투수 화면용 public/data/pitchers.json 과 pitchers/<ID>.json 을 만든다. 공식 투수 기록이 있는 경기만 쓴다. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ArmForm, Faced, Hand, Index, Outing, Pen, Pitcher, PitcherDetail, PitcherIndex, PitcherSummary, Player } from "../src/lib/types.ts";
import { fipConstant, gap, pitchForm, pitchStreaks, roleOf, shift, SPAN, total } from "../src/lib/pitch.ts";
import { classify, line } from "../src/lib/stats.ts";
import { dates, loadDay } from "./store.ts";

const LOG = 10; // 상세 화면에 타석까지 보여주는 등판 수
interface Input {
  out: string; season: string; series: Index["series"]; weekFrom: string; players: Record<string, Player>; pitchers: Record<string, Pitcher>;
  find: (season: string, team: string, name: string) => string | undefined;
}

export function buildPitchers({ out, season, series, weekFrom, players, pitchers, find }: Input) {
  const all = new Map<string, { team: string; name: string; hand: Hand | null; outings: Outing[]; faced: Faced[][]; teams: string[] }>();
  const unknown = new Set<string>();
  let missing = 0;
  for (const date of dates(season)) {
    const day = loadDay(date);
    for (const id of Object.keys(day).sort()) {
      const g = day[id];
      if (!g.pit) { missing++; continue; }
      const first = new Set<number>();
      for (const [side, name, outs, , np, r, er, dec] of g.pit) {
        const sp = !first.has(side), team = side ? g.home : g.away, opp = side ? g.away : g.home, info = pitchers[`${team}|${name}`];
        first.add(side);
        if (!info?.id) { unknown.add(`${team} ${name}`); continue; }
        const rows = g.pa.filter((x) => x[1] !== side && x[3] === name);
        const p = all.get(info.id) ?? { team, name, hand: info.hand, outings: [], faced: [], teams: [] };
        all.set(info.id, p);
        p.team = team; p.name = name; p.teams.push(team);
        p.outings.push({ date, game: id, opp, home: side === 1, sp, outs, np, r, er, dec, kinds: rows.map((x) => classify(x[4])) });
        p.faced.push(rows.map(([inn, , batter, , text, bases, o, pitches]): Faced => {
          const bat = players[find(season, opp, batter) ?? ""]?.bat ?? null;
          // 양타는 투수의 반대 손으로 친다
          return { inn, batter, bat: bat === "S" ? (info.hand ? (info.hand === "L" ? "R" : "L") : null) : bat, text, bases, outs: o, pitches };
        }));
      }
    }
  }
  mkdirSync(join(out, "pitchers"), { recursive: true });
  const list: PitcherSummary[] = [], constant = fipConstant([...all.values()].flatMap((p) => p.outings));
  for (const [id, p] of all) {
    const l = p.outings, role = roleOf(l), n = SPAN[role], sr = series[p.team], now = l.slice(-n), before = l.slice(0, -n);
    list.push({
      id, name: p.name, hand: p.hand, team: p.team, role, season: total(l, constant), recent: total(now, constant), week: total(l.filter((x) => x.date >= weekFrom), constant),
      series: total(l.filter((x) => x.date >= sr.from && x.opp === sr.opp), constant), outings: l.slice(-14).map(({ date, opp, home, sp, outs, np, r, er, dec, kinds }) => ({ date, opp, home, sp, outs, np, r, er, dec, k: kinds.filter((x) => x === "K").length })), streaks: pitchStreaks(l, role), form: pitchForm(l, role), last: l[l.length - 1].date,
    });
    const flat = p.faced.flat(), side = (h: "L" | "R") => line(flat.filter((x) => x.bat === h).map((x) => classify(x.text)));
    const a = before.flatMap((x) => x.kinds), b = now.flatMap((x) => x.kinds), notes: string[] = [];
    for (const [word, of] of [["삼진이", ["K"]], ["볼넷이", ["BB", "IBB"]]] as const) {
      const way = shift(a, b, [...of]), part = (k: typeof a) => `${Math.round((k.filter((x) => (of as readonly string[]).includes(x)).length / k.length) * 100)}%`;
      if (way) notes.push(`${word} 평소보다 뚜렷하게 ${way > 0 ? "많아졌어요" : "줄었어요"}. 타석의 ${part(a)}였는데 최근 ${now.length}번 등판에선 ${part(b)}예요.`);
    }
    const detail: PitcherDetail = { log: l.map((x, i) => ({ game: x.game, pas: p.faced[i] })).slice(-LOG).reverse(), vsL: side("L"), vsR: side("R"), unknown: flat.filter((x) => !x.bat).length, notes };
    writeFileSync(join(out, "pitchers", `${id}.json`), JSON.stringify(detail));
  }
  writeFileSync(join(out, "pitchers.json"), JSON.stringify({ missing, players: list } satisfies PitcherIndex));
  console.log(`투수 ${list.length}명${missing ? `, 투수 기록 없는 경기 ${missing}개` : ""}${unknown.size ? `, ID 없는 투수: ${[...unknown].slice(0, 5).join(", ")}` : ""}`);
  const cell = ({ date, opp, home, sp, outs, np, r, er, dec, kinds }: Outing) => ({ date, opp, home, sp, outs, np, r, er, dec, k: kinds.filter((x) => x === "K").length });
  /** 그 날짜 전까지의 등판으로 본 폼 */
  const at = (id: string, date: string): ArmForm => {
    const past = (all.get(id)?.outings ?? []).filter((x) => x.date < date), role = past.length ? roleOf(past) : "선발";
    return { form: pitchForm(past, role), streaks: pitchStreaks(past, role), outings: past.filter((x) => x.sp).slice(-5).map(cell) };
  };
  /** 그 경기 전의 불펜. 최근 14일 안에 구원으로 나온 투수 가운데 최근 홀드가 많고 자주 나온 순서로 일곱 명을 고른다 */
  const pen = (team: string, date: string, roster: Set<string> | null): Pen => {
    const ago = (x: Outing) => gap(date, x.date);
    let outs = 0, er = 0;
    const arms: { key: number; saves: number; arm: Pen["arms"][number] }[] = [];
    for (const [id, p] of all) {
      const past = p.outings.filter((x, i) => x.date < date && p.teams[i] === team), relief = past.filter((x) => !x.sp);
      for (const x of relief) { outs += x.outs; er += x.er; }
      const lately = relief.filter((x) => ago(x) <= 14);
      if (!lately.length || p.teams[p.outings.filter((x) => x.date < date).length - 1] !== team || roleOf(past) !== "불펜") continue;
      if (roster && !roster.has(p.name.replace(/\(.*\)$/, ""))) continue;
      const t = total(past, constant), month = relief.filter((x) => ago(x) <= 30);
      const saves = month.filter((x) => x.dec === "세").length, holds = month.filter((x) => x.dec === "홀").length;
      arms.push({ key: (saves + holds) * 2 + (lately.length + t.s + t.h) * 0.5, saves, arm: { id, name: p.name, era: t.era === Infinity ? null : t.era, s: t.s, h: t.h, last: past.filter((x) => ago(x) <= 7).map((x) => [x.date, x.np, x.outs, x.r]) } });
    }
    // 마무리는 최근 한 달 세이브가 가장 많은 투수. 맨 아래에 따로 두고, 위에는 필승조부터 여섯 명
    const closer = [...arms].sort((a, b) => b.saves - a.saves || b.arm.s - a.arm.s).find((x) => x.saves >= 2 || x.arm.s >= 5);
    const rest = arms.filter((x) => x !== closer).sort((a, b) => b.key - a.key).slice(0, closer ? 6 : 7);
    return { era: outs ? (er * 27) / outs : null, arms: [...rest, ...(closer ? [closer] : [])].map((x) => x.arm), ...(closer && { closer: closer.arm.id }) };
  };
  return {
    constant, at, pen,
    page: (team: string, name: string) => { const id = pitchers[`${team}|${name}`]?.id; return id && all.has(id) ? id : null; },
    /** 최근 40일 안에 선발로 나온 투수 */
    starters: (date: string) => [...all].filter(([, p]) => p.outings.some((x) => x.sp && x.date < date && Date.parse(date) - Date.parse(x.date) <= 40 * 864e5)).map(([id, p]) => ({ id, hand: p.hand })),
  };
}
