import { applyChanges, baseName, dayNum, forecast, isoDay, OTHER, startsOf, teamGames, type TeamGame } from "./engine.js";
import type { Change, Ranked, SeasonFile, SGame, StartLine } from "./starter-types.ts";
import { innings } from "./pitch.ts";
import { TEAMS } from "./types.ts";

/** 열 경기를 넘어가면 이름을 맞힐 확률이 20% 아래라, 한 명을 짚지 않고 후보와 예상 전력만 보여준다 */
const NEAR = 10;
/** 대표로 뽑힌 투수의 확률이 이보다 낮으면 로테이션 표에서 이름 대신 '미정'으로 둔다 */
export const UNSURE = 0.35;

export interface Starter {
  team: string; name: string | null; pid: string | null;
  kind: "done" | "official" | "admin" | "local" | "pred" | "other" | "far" | "none"; label: string;
  p?: number; top?: Ranked; ranked?: Ranked[]; rest: number | null;
  /** 시범경기 등판만 보고 추정한 개막 직후 선발 */
  spring?: boolean;
}
export interface RotationCell {
  id: string; date: string; opp: string; home: boolean; name: string | null; rest: number | null; first: boolean; p: number | null;
  /** 이번 순번에 나올 차례가 아닌 투수거나, 누가 나올지 불확실한 자리 */
  odd: boolean; four: boolean;
}
export interface Flag { kind: "odd" | "four" | "new"; text: string }
export interface StartStats { n: number; outs: number; war: number | null; era: number | null; whip: number | null; fip: number | null; k: number | null; bb: number | null }

export function outsOf(ip: string | undefined): number {
  const m = (ip ?? "").replace("⅓", "1/3").replace("⅔", "2/3").match(/^(?:(\d+)(?!\/))?\s*(?:(\d)\/3)?$/);
  return m ? (+m[1] || 0) * 3 + (+m[2] || 0) : 0;
}
interface Sum { n: number; o: number; er: number; hr: number; bb: number; k: number; h: number; tbf: number }
const zero = (): Sum => ({ n: 0, o: 0, er: 0, hr: 0, bb: 0, k: 0, h: 0, tbf: 0 });
function add(s: Sum, l: StartLine) {
  s.n++; s.o += outsOf(l.ip);
  for (const key of ["er", "hr", "bb", "k", "h", "tbf"] as const) s[key] += l[key] ?? 0;
}
const rawFip = (s: Sum) => ((13 * s.hr + 3 * s.bb - 2 * s.k) * 3) / s.o;
/**
 * 9이닝당 WAR 추정치. KBO는 WAR을 제공하지 않아서, 2026시즌 네이버 WAR에 맞춘 식을 쓴다.
 * 선발 15경기 이상 45명 기준 상관 0.98, 평균 오차 0.2. FIP는 선발끼리 맞춘 상수를 써야 이 식과 맞는다.
 */
const warRate = (era: number, fip: number) => 0.618 - 0.044 * era - 0.065 * fip;

/** 한 시즌의 선발 기록과 예측. 가정(assume)이 바뀌면 새로 만든다 */
export class Book {
  readonly games: SGame[];
  private readonly raw: Map<string, SGame>;
  private readonly changes: Change[];
  private memo = new Map<string, unknown>();

  readonly file: SeasonFile;
  readonly today: string;
  private readonly weights: number[];
  /** 화면에 쓰는 FIP 상수. 투수 탭과 같은 값 */
  private readonly fip: number | null;

  constructor(file: SeasonFile, assume: Change[], weights: number[], today: string, fip: number | null) {
    this.file = file; this.weights = weights; this.today = today; this.fip = fip;
    this.changes = [...file.changes, ...assume];
    // 선발을 바꿔 넣은 경기에는 원래 선발의 선수 번호가 남지 않게 한다
    const own = (l: StartLine): StartLine => (l.set ? { sp: l.sp, set: l.set } : l);
    this.games = applyChanges(file.games, this.changes).map((g) => (g.a.set || g.h.set ? { ...g, a: own(g.a), h: own(g.h) } : g));
    this.raw = new Map([...this.games, ...file.pre].map((g) => [g.id, g]));
  }
  private once<T>(key: string, make: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, make());
    return this.memo.get(key) as T;
  }

  get(id: string) { return this.raw.get(id); }
  on(date: string): SGame[] { return [...this.games, ...this.file.pre].filter((g) => g.date === date); }
  /** 달력에 쓰는 한 팀의 날짜별 경기 (시범경기 포함) */
  calendar(team: string): Map<string, SGame> {
    return this.once(`cal|${team}`, () => new Map([...this.file.pre, ...this.games].filter((g) => g.away === team || g.home === team).map((g) => [g.date, g])));
  }
  list(team: string): TeamGame[] { return this.once(`list|${team}`, () => teamGames(this.games, team)); }
  /** 그 경기 전까지 실제로 던진 선발 등판 (종료·노게임) */
  played(team: string, before: string): TeamGame[] { return this.list(team).filter((g) => g.sp && (g.status === "종료" || g.status === "노게임") && g.date < before); }

  private options(team: string) { return { off: this.file.off[team], changes: this.changes, weights: this.weights, today: this.today }; }
  private near(team: string) { return this.once(`near|${team}`, () => forecast(this.games, team, { ...this.options(team), count: NEAR })); }
  private far(team: string) { return this.once(`far|${team}`, () => forecast(this.games, team, { ...this.options(team), count: 150, sims: 120 })); }

  /** 선수 화면으로 가는 KBO 선수 번호 */
  pid(team: string, name: string | null): string | null {
    if (!name) return null;
    const ids = this.once(`pid|${team}`, () => {
      const m = new Map<string, string>();
      for (const g of this.list(team)) if (g.sp && g.line.pid) m.set(g.sp, g.line.pid);
      return m;
    });
    return ids.get(name) ?? this.file.opening?.[team]?.pids[name] ?? null;
  }

  starter(g: SGame, side: "a" | "h"): Starter {
    const team = side === "a" ? g.away : g.home, l = g[side];
    const make = (name: string | null, kind: Starter["kind"], label: string, more: Partial<Starter> = {}): Starter =>
      ({ team, name, pid: l.pid && l.sp === name ? l.pid : this.pid(team, name), kind, label, rest: g.pre ? null : this.restBefore(team, name, g.date), ...more });
    if (g.status === "종료" || g.status === "노게임") return make(l.sp || null, "done", "선발");
    if (l.sp) {
      const kind = l.set ?? "official";
      return make(l.sp, kind, { local: "내 가정", admin: "등록된 선발", official: "예고 선발" }[kind]);
    }
    if (g.status === "취소") return make(null, "none", "취소");
    if (g.pre) return make(null, "none", "선발");
    const p = this.near(team)[g.id];
    if (!p) {
      const early = this.early(team, g);
      if (early) return make(early.top.name, "pred", "예상 선발", { ...early, p: early.top.p, rest: null, spring: true });
      const ready = g.status === "예정" && g.date >= this.today && startsOf(this.list(team)).length >= 5;
      return ready ? make(null, "far", "아직 후보 단계", { ranked: this.far(team)[g.id]?.ranked }) : make(null, "none", "선발");
    }
    const top = p.ranked.find((x) => x.name === p.pick);
    if (!top) return make(null, "none", "선발");
    if (top.name === OTHER) return make(null, "other", "대체 선발 예상", { p: top.p, top, ranked: p.ranked });
    return make(top.name, "pred", "예상 선발", { p: top.p, top, ranked: p.ranked, rest: top.rest });
  }

  /** 5경기를 치르기 전, 시범경기로 추정한 선발. 직접 넣은 가정과는 섞지 않는다 */
  private early(team: string, g: SGame): { top: Ranked; ranked: Ranked[] } | null {
    const o = g.status === "예정" && g.date >= this.today ? this.file.opening?.[team]?.games[g.id] : undefined;
    if (!o?.pick) return null;
    const ranked = o.ranked.map((x): Ranked => ({ name: x.name ?? OTHER, p: x.p, rest: null, missed: null, note: x.name ? `${slash(x.date!)} 시범경기 ${innings(x.outs!)}이닝` : "시범경기에서 길게 던지지 않은 투수" }));
    return { top: ranked.find((x) => x.name === o.pick)!, ranked };
  }

  private restBefore(team: string, name: string | null, date: string): number | null {
    const last = name ? this.played(team, date).findLast((x) => x.sp === name) : undefined;
    return last ? dayNum(date) - last.day - 1 : null;
  }

  // ── 기록 ────────────────────────────────────────────────────────────────
  starts(team: string, name: string, before: string) {
    const all = this.played(team, before).filter((g) => g.sp === name);
    return all.map((g, i) => ({ ...g, rest: i ? g.day - all[i - 1].day - 1 : null }));
  }
  /** 이번 시즌 그 팀을 상대한 선발 등판 */
  against(team: string, name: string, opp: string, before: string): { n: number; outs: number; era: number | null } {
    const l = this.starts(team, name, before).filter((g) => g.status === "종료" && g.opp === opp), outs = l.reduce((a, g) => a + outsOf(g.line.ip), 0);
    return { n: l.length, outs, era: outs ? (l.reduce((a, g) => a + (g.line.er ?? 0), 0) * 27) / outs : null };
  }
  /** 리그 선발 전체의 FIP가 ERA와 같아지도록 맞추는 상수 */
  private startersFip(): number {
    return this.once("fip", () => {
      const t = zero();
      for (const g of this.games) if (g.status === "종료") for (const l of [g.a, g.h]) if (l.tbf) add(t, l);
      return t.o ? (t.er * 27) / t.o - rawFip(t) : NaN;
    });
  }
  private rate(s: Sum) { return s.o ? warRate((s.er * 27) / s.o, rawFip(s) + this.startersFip()) : 0; }
  stats(team: string, name: string, before: string): StartStats {
    const s = zero();
    for (const g of this.starts(team, name, before)) if (g.status === "종료") add(s, g.line);
    const ok = (v: number) => (Number.isFinite(v) ? v : null);
    return {
      n: s.n, outs: s.o, war: s.tbf ? ok((s.o / 27) * this.rate(s)) : null, era: ok((s.er * 27) / s.o), whip: ok(((s.h + s.bb) * 3) / s.o),
      fip: s.tbf ? ok(rawFip(s) + (this.fip ?? this.startersFip())) : null, k: s.tbf ? (100 * s.k) / s.tbf : null, bb: s.tbf ? (100 * s.bb) / s.tbf : null,
    };
  }
  /** 리그 선발들의 전력. 이닝이 적은 투수는 리그 평균 60이닝을 섞어 과대평가를 막는다 */
  private power(before: string) {
    return this.once(`power|${before}`, () => {
      const by = new Map<string, Sum>(), all = zero();
      for (const g of this.games) {
        if (g.status !== "종료" || g.date >= before) continue;
        for (const [l, t] of [[g.a, g.away], [g.h, g.home]] as const) {
          if (!l.tbf) continue;
          const key = `${t}|${l.sp}`, s = by.get(key) ?? zero();
          by.set(key, s); add(s, l); add(all, l);
        }
      }
      if (!all.o) return null;
      const avg = this.rate(all), rate = new Map<string, number>(), few = zero();
      for (const [key, s] of by) {
        if (s.n >= 3) rate.set(key, (this.rate(s) * s.o + avg * 180) / (s.o + 180));
        else for (const k of ["o", "er", "hr", "bb", "k"] as const) few[k] += s[k];
      }
      return { rate, sorted: [...rate.values()].sort((a, b) => b - a), rest: few.o ? this.rate(few) : avg };
    });
  }
  /** 선발 한 명의 전력 순위 */
  rank(team: string, name: string, date: string): string {
    const t = this.power(date);
    if (!t || t.sorted.length < 20) return "";
    const v = t.rate.get(`${team}|${name}`);
    return v === undefined ? "전력 순위는 3경기부터" : `선발 전력 ${t.sorted.length}명 중 ${t.sorted.filter((x) => x > v).length + 1}위`;
  }
  /** 최근 열 번의 선발을 평균 낸 로테이션 전력의 구단 순위. 누가 나올지 모르는 먼 경기에 쓴다 */
  teamRank(team: string): string {
    const t = this.power(this.today);
    if (!t) return "";
    const avg = this.once("rotation", () => new Map(TEAMS.map((x) => {
      const l = startsOf(this.list(x)).slice(-10);
      return [x as string, l.reduce((v, s) => v + (t.rate.get(`${x}|${s.sp}`) ?? t.rest), 0) / (l.length || 1)];
    })));
    return `로테이션 전력 10팀 중 ${[...avg.values()].filter((v) => v > avg.get(team)!).length + 1}위`;
  }

  // ── 로테이션 ────────────────────────────────────────────────────────────
  /** date 앞의 다섯 경기와, date부터 다섯 경기. 지난 날짜면 아랫줄도 실제 선발이다 */
  rotation(team: string, date: string): { past: RotationCell[]; next: RotationCell[]; flags: Flag[]; /** 순번을 말할 만큼 경기를 치렀는지 */ ready: boolean } {
    return this.once(`rot|${team}|${date}`, () => {
      const starts = this.played(team, date), last = new Map<string, number>();
      const cell = (g: TeamGame, name: string | null, p: number | null): RotationCell => {
        const was = name ? last.get(name) : undefined, rest = was === undefined ? null : g.day - was - 1;
        if (name) last.set(name, g.day);
        return { id: g.id, date: g.date, opp: g.opp, home: g.home, name, rest, first: !!name && was === undefined, p, odd: false, four: rest !== null && rest <= 4 };
      };
      const past = starts.map((g) => cell(g, g.sp, null)).slice(-5);
      const live = date >= this.today, off = live ? this.file.off[team] ?? {} : {};
      const out = new Set(live ? this.changes.filter((c) => c.team === team && c.type === "로테이션 제외").map((c) => c.player!) : []);
      const six = sixMan(starts.map((s) => s.sp!));
      // 다음 차례 순서: 마지막 등판이 오래된 투수부터. 말소되거나 제외된 투수는 뺀다
      const recent: string[] = [];
      for (const s of starts.slice(-8).reverse()) if (recent.length < (six ? 6 : 5) && !recent.includes(s.sp!)) recent.push(s.sp!);
      const queue = recent.reverse().filter((n) => !(baseName(n) in off) && !out.has(n));
      const ready = starts.length >= 5;
      const coming = this.list(team).filter((g) => g.date >= date && g.status !== "취소").slice(0, 5).map((g) => {
        const s = this.starter(this.raw.get(g.id)!, g.home ? "h" : "a"), guess = s.kind === "pred" || s.kind === "other" || s.kind === "far";
        return { g, s, guess, unsure: guess && (!s.name || (s.p ?? 0) < UNSURE) };
      });
      const next = coming.map(({ g, s, guess, unsure }, i) => {
        const c = cell(g, unsure ? null : s.name, guess ? s.p ?? null : null);
        const at = c.name ? queue.indexOf(c.name) : -1;
        c.odd = ready && (unsure ? s.kind !== "far" : !!c.name && at !== 0);
        if (at >= 0) queue.splice(0, at + 1); // 건너뛴 투수는 이번 바퀴에서 뺀다
        // 순번에 없던 투수가 끼어든 자리: 원래 차례이던 투수가 곧 나오면 하루 밀린 것이고, 아니면 그 자리를 대신한 것이다
        else if (c.odd && !coming.slice(i + 1, i + 3).some((x) => !x.unsure && x.s.name === queue[0])) queue.shift();
        if (c.name) queue.push(c.name);
        return c;
      });
      const flags: Flag[] = [];
      if (ready) {
        if (live) for (const c of next) if (c.odd) flags.push({ kind: "odd", text: `${+c.date.slice(8)}일 ${c.name ? "순번 변경" : "자리 빔"}` });
        if (six) flags.push({ kind: "odd", text: "6선발" });
        for (const c of past) if (c.four) flags.push({ kind: "four", text: `${c.name} 4일턴` });
        if (starts.length >= 12) for (const c of past) {
          if (c.first) flags.push({ kind: "new", text: `${c.name} 첫 선발` });
          else if (c.rest !== null && c.rest >= 19) flags.push({ kind: "new", text: `${c.name} ${c.rest + 1}일 만` });
        }
      }
      return { past, next, flags, ready };
    });
  }
}

/** 최근 다섯 번의 선발 가운데 셋 이상이 다섯 명을 거쳐 정확히 여섯 경기 만에 돌아왔으면 6선발로 본다 */
export function sixMan(starts: string[]): boolean {
  let six = 0;
  for (let i = Math.max(0, starts.length - 5); i < starts.length; i++) {
    const prev = starts.lastIndexOf(starts[i], i - 1);
    if (i > 0 && prev >= 0 && i - prev === 6 && new Set(starts.slice(prev, i)).size === 6) six++;
  }
  return six >= 3;
}

/** 후보 한 명을 고른 근거 */
export function reason(x: Ranked): string {
  if (x.note) return x.note;
  if (x.name === OTHER) return "최근 선발이 아닌 투수";
  const parts: string[] = [];
  if (x.off !== undefined) parts.push(`${slash(isoDay(x.off))} 말소`);
  if (x.rest !== null) parts.push(`${x.rest}일 휴식`);
  if (x.missed === 4) parts.push("정상 순번");
  else if (x.missed !== null && x.missed >= 5) parts.push(`${x.missed}경기째 등판 없음`);
  return parts.join(", ");
}
export const slash = (iso: string) => `${+iso.slice(5, 7)}/${+iso.slice(8)}`;
export { OTHER, dayNum, isoDay };
