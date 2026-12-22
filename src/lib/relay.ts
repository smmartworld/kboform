import type { BoxRow, PaRow } from "./types.ts";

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

export function parseRelay(html: string): { pa: PaRow[]; box: BoxRow[] } {
  const table = (first: string) => [...html.matchAll(new RegExp(`<table[^>]*summary="${first}[^>]*>([\\s\\S]*?)</table>`, "g"))].map((m) => cells(m[1]).filter((r) => r.length > 5 && /^\d/.test(r[1])));
  const batters = table("타자,타수,득점,안타,홈런"), pitchers = table("이닝,타자,투구");
  if (batters.length !== 2 || pitchers.length !== 2) throw new Error("라인업 표를 찾지 못함");
  const box = batters.flatMap((rows, s) => rows.map((r): BoxRow => [s as 0 | 1, r[0], +r[1], +r[2], +r[3], +r[4], +r[5], +r[6]]));
  return { pa: parsePas(relayLines(html), [pitchers[0][0]?.[0] ?? "", pitchers[1][0]?.[0] ?? ""]), box };
}
