import type { BoxRow, PaRow, PitRow } from "./types.ts";

/**
 * KBO 홈페이지 문자중계 한 페이지에서 타석과 경기 기록을 뽑는다.
 * 문장은 이닝별로 묶여 있고, 묶음 안에서는 최신 문장이 위에 있다.
 */
const clean = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const SUB = /^(.+?) : (.+?) \(으\)로 (?:교체|수비위치 변경)/;

export function relayLines(html: string): string[] {
  const innings = new Map<number, string[]>();
  for (const m of html.matchAll(/<span id="rptLiveText(\d+)_[^>]*>([\s\S]*?)<\/span>/g)) {
    const n = +m[1], t = clean(m[2]);
    if (!innings.has(n)) innings.set(n, []);
    if (t) innings.get(n)!.push(t);
  }
  return [...innings.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, l]) => l.reverse());
}

/** 주자 명단에 '이름 → 루'로 기록한다. 같은 순간 두 주자가 한 루에 걸쳐도 섞이지 않는다. */
export function parsePas(lines: string[], starters: [string, string]): PaRow[] {
  const out: PaRow[] = [], pitcher: [string, string] = [...starters];
  let inn = 0, side: 0 | 1 = 0, outs = 0, pitches = 0, on = new Map<string, number>();
  let before = { bases: 0, outs: 0 }, waiting = false;
  const snap = () => ({ bases: [...on.values()].reduce((b, x) => b | (1 << (x - 1)), 0), outs: Math.min(outs, 2) });
  for (const raw of lines) {
    const head = raw.match(/^(\d+)회(초|말) .*공격/);
    if (head) { inn = +head[1]; side = head[2] === "초" ? 0 : 1; outs = 0; pitches = 0; on = new Map(); before = snap(); waiting = false; continue; }
    const pitch = raw.match(/^- (\d+)구 /);
    if (pitch) { pitches = +pitch[1]; continue; }
    if (/^\d+번타자 /.test(raw) && !raw.includes(" : ")) { pitches = 0; before = snap(); waiting = true; continue; }
    const sub = raw.match(SUB);
    if (sub) {
      const to = sub[2].split(" ");
      if (to[0] === "투수" && to[1]) pitcher[side === 0 ? 1 : 0] = to[1];
      const runner = sub[1].match(/^([123])루주자 (.+)$/);
      if (runner && to[0] === "대주자") { on.delete(runner[2]); on.set(to[1], +runner[1]); }
      continue;
    }
    const run = raw.match(/^([123])루주자 (.+?) : (.+)$/);
    if (run) {
      const base = run[3].match(/([23])루까지 (?:진루|진출)/);
      if (/홈인/.test(run[3])) on.delete(run[2]);
      else if (/아웃/.test(run[3].replace(/\(.*?\)/g, "")) ) { on.delete(run[2]); outs++; }
      else if (base) on.set(run[2], +base[1]);
      continue;
    }
    const res = raw.match(/^(\S+) : (.+)$/);
    if (!res || !waiting) continue;
    const [, name, text] = res, t = text.replace(/\(.*?\)/g, "");
    out.push([inn, side, name, pitcher[side === 0 ? 1 : 0], text, before.bases, before.outs, pitches]);
    waiting = false;
    if (/홈런/.test(t)) continue;
    if (/3루타/.test(t)) on.set(name, 3);
    else if (/2루타/.test(t)) on.set(name, 2);
    else if (/아웃/.test(t) && !/출루|폭투|포일/.test(t)) outs++;
    else if (!/희생플라이/.test(t)) on.set(name, 1);
    else outs++;
  }
  return out;
}

const cells = (html: string) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => clean(c[1])));

/** 투수 표 한 줄. 저장할 기록과, 타석 기록과 맞춰볼 [피안타, 홈런, 삼진] */
export interface PitLine { row: PitRow; check: [number, number, number] }
/** "4 2/3", "1/3", "4.2" → 아웃 수 */
export const toOuts = (s: string) => {
  const m = s.trim().match(/^(?:(\d+)(?!\/))?(?:[ .]?(\d)(?:\/3)?)?$/);
  if (!s.trim() || !m) throw new Error(`이닝을 읽지 못함: ${s}`);
  return +(m[1] ?? 0) * 3 + +(m[2] ?? 0);
};

export function parseRelay(html: string): { pa: PaRow[]; box: BoxRow[]; pit: PitLine[] } {
  const table = (first: string) => [...html.matchAll(new RegExp(`<table[^>]*summary="${first}[^>]*>([\\s\\S]*?)</table>`, "g"))].map((m) => cells(m[1]).filter((r) => r.length > 5 && /^\d/.test(r[1])));
  const batters = table("타자,타수,득점,안타,홈런"), pitchers = table("이닝,타자,투구");
  if (batters.length !== 2 || pitchers.length !== 2) throw new Error("라인업 표를 찾지 못함");
  const box = batters.flatMap((rows, s) => rows.map((r): BoxRow => [s as 0 | 1, r[0], +r[1], +r[2], +r[3], +r[4], +r[5], +r[6]]));
  // 투수, 이닝, 타자, 투구, 타수, 안타, 홈런, 희타, 볼넷, 삼진, 실점, 자책
  const pit = pitchers.flatMap((rows, s) => rows.map((r): PitLine => ({ row: [s as 0 | 1, r[0], toOuts(r[1]), +r[2], +r[3], +r[10], +r[11]], check: [+r[5], +r[6], +r[9]] })));
  return { pa: parsePas(relayLines(html), [pitchers[0][0]?.[0] ?? "", pitchers[1][0]?.[0] ?? ""]), box, pit };
}

const DECISION: Record<string, string> = { 승: "승", 패: "패", 세: "세", 홀드: "홀" };
/** 경기가 끝난 뒤의 공식 기록표(GetBoxScoreScroll). 문자중계 표에 없는 승·패·세·홀이 있다 */
export function parseBox(json: string): PitLine[] {
  const teams = (JSON.parse(json).arrPitcher ?? []) as { table: string }[];
  if (teams.length !== 2) throw new Error("투수 기록표가 없음");
  return teams.flatMap(({ table }, s) => {
    const t = JSON.parse(table) as { headers: { row: { Text: string }[] }[]; rows: { row: { Text: string }[] }[] };
    const head = t.headers[0].row.map((c) => clean(c.Text));
    return t.rows.map(({ row }): PitLine => {
      const get = (k: string) => { const i = head.indexOf(k); if (i < 0) throw new Error(`투수 기록표에 ${k} 칸이 없음`); return clean(row[i].Text); };
      const r: PitRow = [s as 0 | 1, get("선수명"), toOuts(get("이닝")), +get("타자"), +get("투구수"), +get("실점"), +get("자책")];
      const d = DECISION[get("결과")];
      if (d) r.push(d);
      return { row: r, check: [+get("피안타"), +get("홈런"), +get("삼진")] };
    });
  });
}

/**
 * 공식 '상대 타자' 수대로 타석을 등판 순서에 나눠 투수 이름을 맞춘다.
 * 투수가 바뀐 직후의 첫 타자와, 한 팀에 이름이 같은 두 투수를 바로잡는다.
 * 타석 수가 다르면 건드리지 않는다.
 */
export function assign(pa: PaRow[], pit: PitRow[]): boolean {
  let ok = true;
  for (const team of [0, 1] as const) {
    const rows = pa.filter((r) => r[1] !== team), staff = pit.filter((r) => r[0] === team);
    if (staff.reduce((a, r) => a + r[3], 0) !== rows.length) { ok = false; continue; }
    let i = 0;
    for (const p of staff) for (let n = 0; n < p[3]; n++, i++) {
      if (!rows[i][3].startsWith(`${p[1]}(`)) rows[i][3] = p[1]; // 이미 '이승현(좌)'로 나뉜 이름은 되돌리지 않는다
    }
  }
  return ok;
}
