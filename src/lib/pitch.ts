import { atLeast, line, place } from "./stats.ts";
import type { Form, Kind, Outing, PitchLine, Role, Streak } from "./types.ts";

/** 한 줄에 보여주는 등판 수. 폼도 같은 구간으로 본다 */
export const SPAN: Record<Role, number> = { 선발: 5, 불펜: 10 };
const MIN_FORM: Record<Role, number> = { 선발: 10, 불펜: 25 };

/** 최근 다섯 번 중 세 번 이상 선발이면 선발 */
export const roleOf = (l: Outing[]): Role => { const last = l.slice(-5); return last.filter((x) => x.sp).length * 2 > last.length ? "선발" : "불펜"; };

/** 삼진, 볼넷·사구, 홈런만으로 본 9이닝당 점수. 상수를 더하기 전 값 */
const fipRaw = (vs: { hr: number; bb: number; k: number }, outs: number) => ((13 * vs.hr + 3 * vs.bb - 2 * vs.k) * 3) / outs;
/** 리그 전체의 FIP가 리그 ERA와 같아지도록 맞추는 상수 */
export function fipConstant(l: Outing[]): number {
  const t = total(l, 0);
  return t.outs ? (t.er * 27) / t.outs - fipRaw(t.vs, t.outs) : 0;
}

export function total(l: Outing[], constant: number): PitchLine {
  const sum = (f: (x: Outing) => number) => l.reduce((a, x) => a + f(x), 0), kinds = l.flatMap((x) => x.kinds);
  const outs = sum((x) => x.outs), er = sum((x) => x.er), vs = line(kinds);
  const walks = kinds.filter((k) => k === "BB" || k === "IBB").length;
  const won = (d: string) => l.filter((x) => x.dec === d).length;
  return {
    g: l.length, gs: l.filter((x) => x.sp).length, outs, r: sum((x) => x.r), er, np: sum((x) => x.np), w: won("승"), l: won("패"), s: won("세"), h: won("홀"), vs, walks,
    era: outs ? (er * 27) / outs : er ? Infinity : null, fip: outs ? fipRaw(vs, outs) + constant : null, whip: outs ? ((vs.h + walks) * 3) / outs : null,
  };
}

/** 등판 한 칸의 색. 선발은 퀄리티스타트(6이닝 3자책 이하)나 5이닝 무실점, 불펜은 무실점이면 잘 던진 날 */
export function toneOf(x: Pick<Outing, "sp" | "outs" | "r" | "er">): 1 | 0 | -1 | -2 {
  if (!x.sp) return x.r === 0 ? 1 : x.r === 1 ? (x.outs >= 9 ? 0 : -1) : -2;
  if ((x.outs >= 18 && x.er <= 3) || (x.outs >= 15 && x.r === 0)) return 1;
  return x.r >= 6 || (x.r >= 4 && x.outs < 12) ? -2 : x.r >= 4 || x.outs < 12 ? -1 : 0;
}

/** 최근 등판의 실점과 피OPS를 반씩 합친 점수가, 이 투수의 같은 길이 모든 구간 중 어디쯤인지. 높을수록 잘 던진 것 */
export function pitchForm(l: Outing[], role: Role): Form | null {
  const n = SPAN[role];
  if (l.length < MIN_FORM[role]) return null;
  const runs: number[] = [], hits: number[] = [];
  for (let i = n; i <= l.length; i++) {
    const part = l.slice(i - n, i);
    runs.push(part.reduce((a, x) => a + x.r, 0) / Math.max(1, part.reduce((a, x) => a + x.outs, 0)));
    hits.push(line(part.flatMap((x) => x.kinds)).ops ?? 0);
  }
  const rank = (all: number[], v: number) => all.filter((x) => x > v + 1e-9).length + all.filter((x) => Math.abs(x - v) <= 1e-9).length / 2;
  return place(runs.map((v, i) => rank(runs, v) + rank(hits, hits[i])));
}

/** 삼진·볼넷이 우연으로 보기 어려울 만큼(한쪽 5% 이하) 평소와 다른지. 1 증가, -1 감소 */
export function shift(before: Kind[], now: Kind[], of: Kind[]): -1 | 0 | 1 {
  if (before.length < 60 || now.length < 20) return 0;
  const p = before.filter((k) => of.includes(k)).length / before.length, x = now.filter((k) => of.includes(k)).length;
  return atLeast(x, now.length, p) <= 0.05 ? 1 : 1 - atLeast(x + 1, now.length, p) <= 0.05 ? -1 : 0;
}

/** 지금 이어지고 있는 흐름. 눈에 띄는 것만 최대 두 개 */
export function pitchStreaks(l: Outing[], role: Role): Streak[] {
  const out: Streak[] = [], last = [...l].reverse();
  const run = (list: Outing[], f: (x: Outing) => boolean) => { const i = list.findIndex((x) => !f(x)); return i < 0 ? list.length : i; };
  const zero = run(last, (x) => x.r === 0), hit = run(last, (x) => x.r > 0), homer = run(last, (x) => x.kinds.includes("HR"));
  if (zero >= (role === "선발" ? 2 : 3)) out.push({ text: `${zero}경기 연속 무실점`, good: true });
  if (role === "선발") {
    const starts = last.filter((x) => x.sp), qs = run(starts, (x) => x.outs >= 18 && x.er <= 3), short = run(starts, (x) => x.outs < 15);
    if (qs >= 2) out.push({ text: `${qs}경기 연속 QS`, good: true });
    if (short >= 2) out.push({ text: `${short}경기 연속 5회 못 채움`, good: false });
  } else if (hit >= 2) out.push({ text: `${hit}경기 연속 실점`, good: false });
  if (homer >= (role === "선발" ? 3 : 2)) out.push({ text: `${homer}경기 연속 피홈런`, good: false });
  const n = SPAN[role], now = l.slice(-n).flatMap((x) => x.kinds), before = l.slice(0, -n).flatMap((x) => x.kinds);
  const bb = shift(before, now, ["BB", "IBB"]), k = shift(before, now, ["K"]);
  if (bb) out.push({ text: bb > 0 ? "최근 볼넷 증가" : "최근 볼넷 감소", good: bb < 0 });
  if (k) out.push({ text: k > 0 ? "최근 삼진 증가" : "최근 삼진 감소", good: k > 0 });
  return out.slice(0, 2);
}

/** 두 날짜 사이의 날 수 */
export const gap = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
/** 쉬는 날을 세는 기준일. 시즌 중이면 오늘, 비시즌이거나 수집이 멈췄으면 마지막 경기 다음 날 */
export const baseDay = (through: string, today: string) => (gap(today, through) >= 0 && gap(today, through) <= 7 ? today : new Date(Date.parse(through) + 864e5).toISOString().slice(0, 10));
/** 기준일 경기 전에 본 상태. 연투와 투구 수 모두 기준일 전날까지만 센다 */
export function restOf(l: { date: string; np: number }[], on: string) {
  const past = l.filter((x) => x.date < on), days = [...new Set(past.map((x) => x.date))].sort().reverse();
  let row = 1;
  while (days[row] && gap(days[row - 1], days[row]) === 1) row++;
  const last = days.length ? gap(on, days[0]) : 0, tired = last === 1 && row > 1;
  const thrown = (n: number) => past.filter((x) => gap(on, x.date) <= n).reduce((a, x) => a + x.np, 0);
  return { text: !days.length ? "오늘 첫 등판" : tired ? `${row}연투` : last === 1 ? "어제 등판" : `${last - 1}일 휴식`, tired, d3: thrown(3), d7: thrown(7) };
}

export const CALENDAR = 14;
/** 불펜 달력에 그릴 날짜들. 기준일에 아직 안 던졌으면 전날까지 */
export function calendar(l: { date: string }[], on: string): string[] {
  const end = Date.parse(on) - (l.some((x) => x.date === on) ? 0 : 864e5);
  return Array.from({ length: CALENDAR }, (_, i) => new Date(end - (CALENDAR - 1 - i) * 864e5).toISOString().slice(0, 10));
}

const THIRD = ["", "⅓", "⅔"];
export const innings = (outs: number) => `${Math.floor(outs / 3) || (outs % 3 ? "" : 0)}${THIRD[outs % 3]}`;
export const era = (v: number | null) => (v === null ? "-" : v === Infinity ? "∞" : v.toFixed(2));
