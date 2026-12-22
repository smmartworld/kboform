import type { Cell, Form, Kind, Line, Streak } from "./types.ts";

export const WINDOW = 20;

/** 중계 문장의 결과 부분을 분류한다. 순서가 중요하다. */
export function classify(text: string): Kind {
  const t = text.replace(/\(.*?\)/g, "");
  if (/홈런/.test(t)) return "HR";
  if (/3루타/.test(t)) return "3B";
  if (/2루타/.test(t)) return "2B";
  if (/1루타|안타/.test(t)) return "1B";
  if (/고의\s?4구|고의사구/.test(t)) return "IBB";
  if (/볼넷/.test(t)) return "BB";
  if (/몸에 맞는|사구/.test(t)) return "HBP";
  if (/삼진|낫\s?아웃|쓰리번트/.test(t)) return "K"; // 낫아웃은 출루해도 삼진
  if (/희생플라이/.test(t)) return "SF";
  if (/희생번트/.test(t)) return "SH"; // 실책·야수선택으로 살아도 희생번트
  if (/방해/.test(t)) return "INT";
  if (/실책/.test(t) && !/병살/.test(t)) return "ROE";
  return "OUT";
}

const BASES: Partial<Record<Kind, number>> = { "1B": 1, "2B": 2, "3B": 3, HR: 4 };

export function line(kinds: Kind[]): Line {
  let ab = 0, h = 0, hr = 0, bb = 0, k = 0, tb = 0, sf = 0;
  for (const x of kinds) {
    if (x === "BB" || x === "IBB" || x === "HBP") bb++;
    else if (x === "SF") sf++;
    else if (x !== "SH" && x !== "INT") ab++;
    if (x === "K") k++;
    if (x === "HR") hr++;
    const b = BASES[x];
    if (b) { h++; tb += b; }
  }
  const den = ab + bb + sf; // 희생번트는 출루율 분모에서 빠진다
  const avg = ab ? h / ab : null, obp = den ? (h + bb) / den : null, slg = ab ? tb / ab : null;
  return { pa: kinds.length, ab, h, hr, bb, k, avg, obp, slg, ops: obp === null ? null : obp + (slg ?? 0) };
}

/** 오래된 순 타석에서 20타석씩 묶어 한 타석씩 밀어가며 구한 OPS. i번째 값은 i+19번째 타석까지의 기록이다. */
export function rolling(kinds: Kind[], size = WINDOW): number[] {
  const out: number[] = [];
  for (let i = size; i <= kinds.length; i++) out.push(line(kinds.slice(i - size, i)).ops ?? 0);
  return out;
}

export const MIN_FORM_PA = 100;

/** 지금 20타석이 그 선수 자신의 모든 20타석 구간 중 어디쯤인지 (0~100, 높을수록 좋음) */
export function form(kinds: Kind[]): Form | null {
  if (kinds.length < MIN_FORM_PA) return null;
  return place(rolling(kinds));
}

/** 마지막 값이 전체 값 중 어디쯤인지 다섯 단계로 나눈다 */
export function place(all: number[]): Form {
  const now = all[all.length - 1];
  const below = all.filter((x) => x < now - 1e-9).length, same = all.filter((x) => Math.abs(x - now) <= 1e-9).length;
  const pct = Math.min(99, Math.max(1, Math.round(((below + same / 2) / all.length) * 100)));
  const [label, tone] = pct >= 90 ? ["아주 좋음", 2] : pct >= 70 ? ["좋음", 1] : pct > 30 ? ["평소 수준", 0] : pct > 10 ? ["주춤", -1] : ["많이 주춤", -2];
  return { pct, label, tone } as Form;
}

/** 확률 p인 일이 n번 중 x번 이상 일어날 확률 */
export function atLeast(x: number, n: number, p: number): number {
  let sum = 0, c = 1;
  for (let i = 0; i <= n; i++) {
    if (i >= x) sum += c * p ** i * (1 - p) ** (n - i);
    c = (c * (n - i)) / (i + 1);
  }
  return sum;
}

/** 삼진·볼넷이 우연으로 보기 어려울 만큼(한쪽 5% 이하) 평소와 다르면 알려준다 */
export function notes(before: Line, now: Line): string[] {
  const out: string[] = [];
  if (before.pa < 80 || now.pa < WINDOW) return out;
  for (const [key, name, more, less] of [["k", "삼진", "많아졌어요", "줄었어요"], ["bb", "볼넷·사구", "많아졌어요", "줄었어요"]] as const) {
    const p = before[key] / before.pa, x = now[key], usual = (p * now.pa).toFixed(1);
    if (atLeast(x, now.pa, p) <= 0.05) out.push(`${name}이 평소보다 뚜렷하게 ${more}. 20타석에 ${usual}개꼴이었는데 최근엔 ${x}개예요.`);
    else if (1 - atLeast(x + 1, now.pa, p) <= 0.05) out.push(`${name}이 평소보다 뚜렷하게 ${less}. 20타석에 ${usual}개꼴이었는데 최근엔 ${x}개예요.`);
  }
  return out.map((s) => s.replace("볼넷·사구이", "볼넷·사구가"));
}

/** 띠 한 칸에 보여줄 결과. 범타는 어떤 아웃인지까지 나눈다 */
export function cellOf(text: string): Cell {
  const kind = classify(text), t = text.replace(/\(.*?\)/g, "");
  if (kind !== "OUT") return kind;
  return /병살|삼중살/.test(t) ? "DP" : /플라이/.test(t) ? "FB" : /라인드라이브/.test(t) ? "LD" : /땅볼|번트/.test(t) ? "GB" : "OUT";
}

const SPOT: [RegExp, string][] = [[/좌중간/, "좌중"], [/우중간/, "우중"], [/투수/, "투"], [/포수/, "포"], [/1루수/, "1"], [/2루수/, "2"], [/3루수/, "3"], [/유격수/, "유"], [/좌익수/, "좌"], [/중견수/, "중"], [/우익수/, "우"]];
const SHORT: Partial<Record<Cell, string>> = { DP: "병살", FB: "뜬", LD: "직", GB: "땅", HR: "홈", "3B": "3", "2B": "2", "1B": "안", BB: "볼넷", IBB: "고의4구", HBP: "사구", K: "삼진", SF: "희플", SH: "희번", ROE: "실책", INT: "방해", OUT: "아웃" };
/** 중계 문장을 '유땅', '좌안', '병살'처럼 줄인다 */
export function short(text: string): string {
  const c = cellOf(text);
  const spot = ["FB", "LD", "GB", "HR", "3B", "2B", "1B"].includes(c) ? SPOT.find(([re]) => re.test(text.replace(/\(.*?\)/g, "")))?.[1] ?? "" : "";
  return spot + SHORT[c];
}

const HIT = ["1B", "2B", "3B", "HR"], WALK = ["BB", "IBB", "HBP"], NOT_AB = [...WALK, "SF", "SH", "INT"];
/** 지금 이어지고 있는 흐름. 오래된 순 타석을 받아 눈에 띄는 것만 최대 두 개 */
export function streaks(pas: { game: string; text: string; kind: Kind }[]): Streak[] {
  const out: Streak[] = [], last = [...pas].reverse(), ten = last.slice(0, 10);
  const cold = last.findIndex((x) => HIT.includes(x.kind));
  const ab = last.slice(0, cold < 0 ? last.length : cold).filter((x) => !NOT_AB.includes(x.kind)).length;
  if (ab >= 8) out.push({ text: `${ab}타수 연속 무안타`, good: false });
  const on = last.findIndex((x) => !HIT.includes(x.kind) && !WALK.includes(x.kind));
  if (on >= 3) out.push({ text: `${on}타석 연속 출루`, good: true });
  const games = [...new Set(last.map((x) => x.game))].map((g) => last.filter((x) => x.game === g)).filter((l) => l.some((x) => !NOT_AB.includes(x.kind)));
  const run = games.findIndex((l) => !l.some((x) => HIT.includes(x.kind))), hot = run < 0 ? games.length : run;
  if (hot >= 4) out.push({ text: `${hot}경기 연속 안타`, good: true });
  const hr = games.slice(0, 5).flat().filter((x) => x.kind === "HR").length;
  if (hr >= 2) out.push({ text: `최근 5경기 ${hr}홈런`, good: true });
  if (ten.length === 10) {
    const k = ten.filter((x) => x.kind === "K").length, dp = ten.filter((x) => cellOf(x.text) === "DP").length;
    if (k >= 5) out.push({ text: `최근 10타석 ${k}삼진`, good: false });
    if (dp >= 2) out.push({ text: `최근 10타석 ${dp}병살`, good: false });
  }
  return out.slice(0, 2);
}
