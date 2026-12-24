/**
 * KBO 홈페이지에서 경기 결과와 타석을 모아 data/<시즌>/days/<날짜>.json 에 쌓는다.
 *
 *   npm run collect                          최근 나흘 + 아직 못 받은 지난 경기
 *   npm run collect -- 2026-03-28 2026-05-17 기간을 지정해서 채우기
 *
 *   npm run collect -- --pitchers            투수 기록이 빈 지난 경기와 타자의 치는 손 채우기 (기간도 지정 가능)
 *
 *   npm run collect -- --pre 2027-03-01 2027-03-20  시범경기를 기간으로 채우기 (평소 실행에서도 2~4월에는 함께 받는다)
 *
 * 받는 데 실패한 경기는 기존 기록을 그대로 둔다. 빈 값으로 덮어쓰지 않는다.
 */
import type { Bat, Day, Fixture, Game, Hand, PitRow } from "../src/lib/types.ts";
import { TEAMS } from "../src/lib/types.ts";
import { line, classify } from "../src/lib/stats.ts";
import { assign, parseBox, parseRelay, type PitLine, toOuts } from "../src/lib/relay.ts";
import { attach, pitches, type Relay } from "../src/lib/naver.ts";
import { dates, finder, loadDay, loadFixtures, loadPitchers, loadPlayers, saveDay, saveFixtures, savePitchers, savePlayers } from "./store.ts";

const BASE = "https://www.koreabaseball.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plus = (date: string, n: number) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); // 한국 날짜

async function request(path: string, form?: Record<string, string>): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      await sleep(250);
      const res = await fetch(BASE + path, {
        method: form ? "POST" : "GET",
        body: form && new URLSearchParams(form),
        headers: { "User-Agent": UA, Referer: `${BASE}/Schedule/GameCenter/Main.aspx`, ...(path.startsWith("/ws/") && { "X-Requested-With": "XMLHttpRequest" }) },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (i === 2) throw e;
      await sleep(3000);
    }
  }
}

interface Listed { G_ID: string; AWAY_NM: string; HOME_NM: string; GAME_STATE_SC: string; CANCEL_SC_ID: string; G_TM: string; T_PIT_P_NM: string; T_PIT_P_ID: number; B_PIT_P_NM: string; B_PIT_P_ID: number }

const fixtures = loadFixtures(), pitcherList = loadPitchers();
const nameById = new Map(Object.entries(pitcherList).filter(([, p]) => p.id).map(([k, p]) => [p.id, k.split("|")[1]]));

/** 확정 라인업 [원정, 홈]. 아직 발표 전이면 null */
async function lineup(id: string, pre: boolean): Promise<Fixture["lineup"]> {
  const raw = JSON.parse(await request("/ws/Schedule.asmx/GetLineUpAnalysis", { leId: "1", srId: pre ? "1" : "0", seasonId: id.slice(0, 4), gameId: id }));
  if (raw?.[0]?.[0]?.LINEUP_CK !== true) return [null, null];
  const names = (x: string) => (JSON.parse(x).rows as { row: { Text: string }[] }[]).map((r) => r.row[2].Text.trim());
  const home = names(raw[3][0]), away = names(raw[4][0]);
  return [away.length === 9 ? away : null, home.length === 9 ? home : null];
}

async function preview(date: string, list: Listed[], pre: boolean) {
  const old = new Map((fixtures[date] ?? []).map((f) => [f.id, f]));
  const out: Fixture[] = (fixtures[date] ?? []).filter((f) => !!f.pre !== pre); // 정규시즌과 시범경기는 서로 건드리지 않는다
  for (const g of list) {
    const away = g.AWAY_NM.trim(), home = g.HOME_NM.trim();
    if (!TEAMS.includes(away as never) || !TEAMS.includes(home as never)) continue;
    const was = old.get(g.G_ID), sp = (n: string | null, i: number | null, k: 0 | 1) => nameById.get(String(i ?? "")) ?? ((n ?? "").trim() || was?.sp[k] || "");
    const f: Fixture = {
      id: g.G_ID, away, home, time: g.G_TM, state: String(g.CANCEL_SC_ID) !== "0" || g.GAME_STATE_SC === "4" ? "취소" : ({ "2": "진행", "3": "종료" } as const)[g.GAME_STATE_SC as "2"] ?? "예정",
      sp: [sp(g.T_PIT_P_NM, g.T_PIT_P_ID, 0), sp(g.B_PIT_P_NM, g.B_PIT_P_ID, 1)], lineup: was?.lineup ?? [null, null], ...(pre && { pre }),
    };
    if (date === today && f.state !== "취소" && !(f.lineup[0] && f.lineup[1])) {
      try { f.lineup = await lineup(f.id, pre); } catch (e) { console.warn(`  ${f.id} 라인업 실패: ${(e as Error).message}`); }
    }
    out.push(f);
  }
  if (out.length) fixtures[date] = out; else delete fixtures[date];
}

let naver = true;
/** 끝난 경기에 구속·구종을 덧붙인다. 한 번이라도 응답이 막히면 이번 실행에서는 더 부르지 않는다. */
async function speeds(id: string, game: Game) {
  if (!naver) return;
  try {
    const found: [string, string, string][] = [];
    for (let inn = 1; inn <= Math.max(...game.pa.map((r) => r[0])); inn++) {
      await sleep(150);
      const res = await fetch(`https://api-gw.sports.naver.com/schedule/games/${id}${id.slice(0, 4)}/relay?inning=${inn}`, { headers: { "User-Agent": UA, Referer: "https://sports.naver.com/" }, signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      found.push(...pitches((await res.json()) as Relay, inn));
    }
    console.log(`  ${id} 구속·구종 ${attach(game.pa, found)}/${game.pa.length}`);
  } catch (e) {
    naver = false;
    console.warn(`  구속·구종은 건너뜀 (네이버 응답 없음: ${(e as Error).message})`);
  }
}

async function collectDay(date: string, pre = false): Promise<{ day: Day; failed: number }> {
  const day = loadDay(date, pre);
  const list = (JSON.parse(await request("/ws/Main.asmx/GetKboGameList", { leId: "1", srId: pre ? "1" : "0", date: date.replaceAll("-", "") })).game ?? []) as Listed[];
  if (date >= today) await preview(date, list, pre);
  if (date > today) return { day: {}, failed: 0 };
  let failed = 0;
  for (const g of list) {
    const away = g.AWAY_NM.trim(), home = g.HOME_NM.trim();
    if (!TEAMS.includes(away as never) || !TEAMS.includes(home as never)) continue; // 올스타전 등
    if (String(g.CANCEL_SC_ID) !== "0" || g.GAME_STATE_SC === "4") { delete day[g.G_ID]; continue; } // 우천취소·노게임
    if (!["2", "3"].includes(g.GAME_STATE_SC) || day[g.G_ID]?.state === "종료") continue;
    try {
      const html = await request(`/Game/LiveTextView2.aspx?leagueId=1&seriesId=${pre ? 1 : 0}&gameId=${g.G_ID}&gyear=${date.slice(0, 4)}`);
      const { pa, box, pit } = parseRelay(html);
      const game: Game = { state: g.GAME_STATE_SC === "3" ? "종료" : "진행", away, home, pa, box };
      let lines = pit;
      if (game.state === "종료") {
        try { lines = await official(g.G_ID, pre); } catch (e) { console.warn(`  ${g.G_ID} 승패 기록 없이 저장: ${(e as Error).message}`); }
      }
      pitching(g.G_ID, game, lines);
      if (game.state === "종료") { check(g.G_ID, game); await speeds(g.G_ID, game); }
      if (pa.length >= (day[g.G_ID]?.pa.length ?? 0)) day[g.G_ID] = game;
    } catch (e) {
      failed++;
      console.warn(`  ${g.G_ID} 실패, 기존 기록 유지: ${(e as Error).message}`);
    }
  }
  return { day, failed };
}

const official = async (id: string, pre = false) => parseBox(await request("/ws/Schedule.asmx/GetBoxScoreScroll", { leId: "1", srId: pre ? "1" : "0", seasonId: id.slice(0, 4), gameId: id }));

/** 투수 기록을 붙이고, 타석의 투수 이름을 공식 등판 순서에 맞춘 뒤 대조한다 */
function pitching(id: string, g: Game, lines: PitLine[]) {
  g.pit = lines.map((x) => x.row);
  const matched = assign(g.pa, g.pit);
  if (g.state !== "종료") return;
  if (!matched) console.warn(`  ${id} 상대 타자 수가 타석 수와 달라 투수 이름을 맞추지 않음`);
  for (const { row, check } of lines) {
    if (lines.some((x) => x.row !== row && x.row[0] === row[0] && x.row[1] === row[1])) continue; // 한 경기에 나온 동명이인
    const l = line(g.pa.filter((r) => r[1] !== row[0] && r[3] === row[1]).map((r) => classify(r[4])));
    if (l.h !== check[0] || l.hr !== check[1] || l.k !== check[2]) console.warn(`  ${id} ${row[1]} 대조 차이: 안타 ${l.h}/${check[0]} 홈런 ${l.hr}/${check[1]} 삼진 ${l.k}/${check[2]}`);
  }
}

/** 문장에서 뽑은 타석을 같은 페이지의 공식 기록표와 대조한다 */
function check(id: string, g: Game) {
  for (const side of [0, 1]) {
    const sum = (i: number) => g.box.filter((r) => r[0] === side).reduce((a, r) => a + (r[i] as number), 0);
    const got = line(g.pa.filter((r) => r[1] === side).map((r) => classify(r[4])));
    if (got.ab !== sum(2) || got.h !== sum(4) || got.hr !== sum(5))
      console.warn(`  ${id} ${side ? "말" : "초"} 대조 차이: 타수 ${got.ab}/${sum(2)} 안타 ${got.h}/${sum(4)} 홈런 ${got.hr}/${sum(5)}`);
  }
}

// ── 선수 ID ───────────────────────────────────────────────────────────────
const SEARCH = "/Player/Search.aspx", PRE = "ctl00$ctl00$ctl00$cphContents$cphContents$cphContents$";
let hidden: Record<string, string> | null = null;

async function search(name: string) {
  if (!hidden) {
    hidden = {};
    for (const [tag] of (await request(SEARCH)).matchAll(/<input[^>]+type="hidden"[^>]*>/g)) {
      const n = tag.match(/name="([^"]+)"/)?.[1];
      if (n) hidden[n] = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    }
  }
  const html = await request(SEARCH, { ...hidden, [`${PRE}ddlTeam`]: "", [`${PRE}ddlPosition`]: "", [`${PRE}txtSearchPlayerName`]: name, [`${PRE}btnSearch`]: "검색" });
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].flatMap(([, tr]) => {
    const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    const link = tr.match(/\/Record\/(Player|Retire)\/\w+[^"]*playerId=(\d+)/);
    return link && td[1] === name ? [{ id: link[2], active: link[1] === "Player", no: parseInt(td[0]) || (td[0] === "0" ? 0 : null), team: td[2], pos: td[3] }] : [];
  });
}

async function register(changed: string[]) {
  const players = loadPlayers();
  const known = finder(players);
  let added = 0;
  for (const date of changed) {
    const season = date.slice(0, 4);
    for (const g of Object.values(loadDay(date))) {
      for (const [, side, name] of g.pa) {
        const team = side ? g.home : g.away;
        const old = known(season, team, name);
        if (old && players[old]) {
          const t = (players[old].teams[season] ??= []);
          if (!t.includes(team)) t.push(team);
          continue;
        }
        if (Object.values(players).some((p) => p.name === name && p.teams[season]?.includes(team))) continue;
        try {
          const all = (await search(name)).filter((x) => x.active && x.pos !== "투수");
          const hit = all.find((x) => x.team === team) ?? (all.length === 1 ? all[0] : null);
          if (!hit) { console.warn(`  선수 ID 못 찾음: ${team} ${name}`); continue; }
          const p = (players[hit.id] ??= { name, no: hit.no, pos: hit.pos, teams: {} });
          p.no = hit.no; p.pos = hit.pos;
          (p.teams[season] ??= []).push(team);
          added++;
        } catch (e) { console.warn(`  선수 검색 실패 ${name}: ${(e as Error).message}`); }
      }
    }
  }
  await batHands(players, changed);
  savePlayers(players);
  await registerPitchers(changed);
  await splitNames(changed);
  if (added) console.log(`새 선수 ${added}명 등록`);
}

/** 처음 보는 투수의 던지는 손을 찾는다. 같은 팀에 동명이인 투수가 있으면 구분할 수 없어 비워 둔다. */
async function registerPitchers(changed: string[]) {
  const need = new Set<string>();
  for (const d of changed) for (const g of Object.values(loadDay(d))) for (const r of g.pa) if (r[3]) need.add(`${r[1] ? g.away : g.home}|${r[3]}`);
  for (const d of changed) for (const g of Object.values(loadDay(d))) for (const r of g.pit ?? []) need.add(`${r[0] ? g.home : g.away}|${r[1]}`);
  for (const l of Object.values(fixtures)) for (const f of l) { if (f.sp[0]) need.add(`${f.away}|${f.sp[0]}`); if (f.sp[1]) need.add(`${f.home}|${f.sp[1]}`); }
  let added = 0;
  for (const k of need) {
    if (pitcherList[k]) continue;
    const [team, name] = k.split("|");
    try {
      const hits = (await search(name)).filter((x) => x.active && x.pos === "투수" && x.team === team);
      if (!hits.length) continue; // 아직 명단에 없으면 다음 실행에서 다시 찾는다
      let hand: Hand | null = null;
      if (hits.length === 1) {
        const m = (await request(`/Record/Player/PitcherDetail/Basic.aspx?playerId=${hits[0].id}`)).match(/투수\(([우좌])([투언])/);
        hand = m ? (m[1] === "좌" ? "L" : m[2] === "언" ? "U" : "R") : null;
      }
      pitcherList[k] = { id: hits.length === 1 ? hits[0].id : "", hand };
      added++;
    } catch (e) { console.warn(`  투수 정보 실패 ${name}: ${(e as Error).message}`); }
  }
  if (added) { savePitchers(pitcherList); console.log(`새 투수 ${added}명 등록`); }
}

/** 타자의 치는 손. 한 번 확인한 선수는 다시 묻지 않는다 */
async function batHands(players: ReturnType<typeof loadPlayers>, changed: string[]) {
  const years = new Set(changed.map((d) => d.slice(0, 4)));
  let added = 0, failed = 0;
  for (const [id, p] of Object.entries(players)) {
    if (p.bat !== undefined || !Object.keys(p.teams).some((s) => years.has(s))) continue;
    try {
      const html = await request(`/Record/Player/HitterDetail/Basic.aspx?playerId=${id}`);
      if (!html.includes(p.name)) throw new Error("선수 화면이 아님");
      const m = html.match(/(?:포수|내야수|외야수|투수)\([우좌][투언]([우좌양])타\)/);
      p.bat = m ? ({ 우: "R", 좌: "L", 양: "S" } as Record<string, Bat>)[m[1]] : null;
      added++;
      failed = 0;
    } catch (e) {
      console.warn(`  치는 손 실패 ${p.name}: ${(e as Error).message}`);
      if (++failed === 5) break; // 연달아 막히면 다음 실행에서 이어서 받는다
    }
  }
  if (added) console.log(`치는 손 ${added}명 확인`);
}

/** 한 팀에 이름이 같은 투수가 둘이면, 각자의 일자별 기록과 비교해 '이승현(좌)'처럼 나눈다 */
async function splitNames(changed: string[]) {
  const logs = new Map<string, Promise<{ name: string; rows: string[][] }[]>>();
  const load = async (key: string, season: string) => {
    const [team, name] = key.split("|");
    const hits = (await search(name)).filter((x) => x.active && x.pos === "투수" && x.team === team);
    const hands: (Hand | null)[] = [];
    for (const [i, h] of hits.entries()) {
      const m = (await request(`/Record/Player/PitcherDetail/Basic.aspx?playerId=${h.id}`)).match(/투수\(([우좌])([투언])/);
      hands[i] = m ? (m[1] === "좌" ? "L" : m[2] === "언" ? "U" : "R") : null;
    }
    const sides = hands.map((h) => (h === "L" ? "좌" : "우")), byHand = !hands.includes(null) && new Set(sides).size === hits.length;
    const out: { name: string; rows: string[][] }[] = [];
    for (const [i, h] of hits.entries()) {
      const old = Object.entries(pitcherList).find(([k, p]) => p.id === h.id && k.startsWith(`${team}|`));
      const label = old ? old[0].split("|")[1] : `${name}(${byHand ? sides[i] : h.no ?? h.id})`;
      if (!old) { pitcherList[`${team}|${label}`] = { id: h.id, hand: hands[i] }; savePitchers(pitcherList); }
      const html = await request(`/Record/Player/PitcherDetail/Daily.aspx?playerId=${h.id}`);
      if (!html.includes(`${season}`)) continue;
      out.push({ name: label, rows: [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, tr]) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim())).filter((r) => /^\d\d\.\d\d$/.test(r[0])) });
    }
    return out;
  };
  for (const date of changed) {
    const day = loadDay(date), md = `${date.slice(5, 7)}.${date.slice(8)}`;
    let touched = false;
    for (const [id, g] of Object.entries(day)) for (const row of g.pit ?? []) {
      const key = `${row[0] ? g.home : g.away}|${row[1]}`;
      if (g.state !== "종료" || pitcherList[key]?.id !== "") continue;
      try {
        if (!logs.has(key)) logs.set(key, load(key, date.slice(0, 4)));
        // 날짜, 상대, 구분, 결과, ERA1, TBF, IP, H, HR, BB, HBP, SO, R, ER
        const starts = g.pit!.find((x) => x[0] === row[0]) === row;
        const same = (r: string[], x: PitRow) => r[0] === md && (r[2] === "선발") === starts && +r[5] === x[3] && toOuts(r[6]) === x[2] && +r[12] === x[5] && +r[13] === x[6];
        const found = (await logs.get(key)!).filter((p) => p.rows.some((r) => same(r, row)));
        if (found.length !== 1) { console.warn(`  ${id} ${row[1]} 동명이인을 나누지 못함`); continue; }
        row[1] = found[0].name;
        touched = true;
      } catch (e) { console.warn(`  ${id} ${row[1]} 동명이인 확인 실패: ${(e as Error).message}`); }
    }
    if (!touched) continue;
    for (const g of Object.values(day)) if (g.pit) assign(g.pa, g.pit);
    saveDay(date, day);
  }
}

/** 이미 받은 경기에 투수 기록만 덧붙인다. 하루마다 저장하므로 중간에 끊겨도 다시 실행하면 이어진다 */
async function fillPitchers(from = "", to = "9999") {
  let filled = 0, failed = 0;
  const touched: string[] = [];
  for (const date of dates(today.slice(0, 4)).filter((d) => d >= from && d <= to)) {
    const day = loadDay(date);
    for (const [id, g] of Object.entries(day)) {
      if (g.state !== "종료" || g.pit) continue;
      try { pitching(id, g, await official(id)); filled++; } catch (e) {
        console.warn(`  ${id} 투수 기록 실패: ${(e as Error).message}`);
        if (++failed >= 5 && !filled) throw new Error("KBO 응답이 계속 실패해서 멈춤");
      }
    }
    saveDay(date, day);
    touched.push(date);
  }
  await register(touched);
  console.log(`투수 기록 ${filled}경기 채움, 실패 ${failed}`);
  if (failed) process.exitCode = 1;
}

const args = process.argv.slice(2), only = args[0] === "--pitchers", preOnly = args[0] === "--pre";
const [from, to] = only || preOnly ? args.slice(1) : args;
if (from && !(/^\d{4}-\d\d-\d\d$/.test(from) && /^\d{4}-\d\d-\d\d$/.test(to ?? ""))) throw new Error("날짜는 2026-03-28 2026-05-17 형식으로 두 개를 넣어주세요.");
if (only) await fillPitchers(from, to);
else {
  if (!preOnly) await collectRecent();
  // 시범경기는 따로 받아서, 여기서 막혀도 정규시즌 수집에는 영향이 없다
  if (preOnly || (!from && +today.slice(5, 7) >= 2 && +today.slice(5, 7) <= 4)) await collectPreseason();
}

async function collectPreseason() {
  const days = new Set<string>();
  if (from) for (let d = from; d <= to && d <= today; d = plus(d, 1)) days.add(d);
  else for (let i = -3; i <= 2; i++) days.add(plus(today, i));
  let failed = 0, saved = 0;
  for (const d of [...days].sort()) {
    try {
      const r = await collectDay(d, true);
      failed += r.failed;
      if (d <= today && (Object.keys(r.day).length || dates(d.slice(0, 4), true).includes(d)) && saveDay(d, r.day, true)) saved++;
    } catch (e) { failed++; console.warn(`  시범경기 ${d} 실패: ${(e as Error).message}`); }
  }
  saveFixtures(fixtures);
  console.log(`시범경기 ${days.size}일 조회, ${saved}일 갱신, 실패 ${failed}`);
  if (failed) process.exitCode = 1;
}

async function collectRecent() {
  const days = new Set<string>();
  if (from) for (let d = from; d <= to && d <= today; d = plus(d, 1)) days.add(d);
  else {
    for (let i = -3; i <= 2; i++) days.add(plus(today, i)); // 이틀 뒤까지는 예고 선발을 본다
    const have = dates(today.slice(0, 4));
    // 수집이 며칠 멈췄으면 마지막 날부터 이어 받는다 (최대 30일, 더 길면 기간을 지정해서 실행)
    if (have.length) for (let d = [have[have.length - 1], plus(today, -30)].sort()[1]; d < today; d = plus(d, 1)) days.add(d);
    for (const d of have.slice(-14)) if (Object.values(loadDay(d)).some((g) => g.state === "진행")) days.add(d);
  }
  let failed = 0;
  const changed: string[] = [];
  for (const d of [...days].sort()) {
    try {
      const r = await collectDay(d);
      failed += r.failed;
      if (d > today) continue;
      if (Object.keys(r.day).length || dates(d.slice(0, 4)).includes(d)) if (saveDay(d, r.day)) changed.push(d);
    } catch (e) {
      failed++;
      console.warn(`  ${d} 일정 실패: ${(e as Error).message}`);
    }
  }
  for (const d of Object.keys(fixtures)) if (d < today) delete fixtures[d];
  saveFixtures(fixtures);
  // 지난 실행에서 못 찾은 선수도 다시 찾도록 최근 며칠은 늘 확인한다
  await register([...new Set([...changed, ...dates(today.slice(0, 4)).slice(-4)])]);
  console.log(`${days.size}일 조회, ${changed.length}일 갱신, 실패 ${failed}`);
  if (failed && !changed.length) process.exitCode = 1; // 전부 실패하면 실행 기록에 실패로 남긴다
}
