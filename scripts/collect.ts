/**
 * KBO 홈페이지에서 경기 결과와 타석을 모아 data/<시즌>/days/<날짜>.json 에 쌓는다.
 *
 *   npm run collect                          최근 나흘 + 아직 못 받은 지난 경기
 *   npm run collect -- 2026-03-28 2026-05-17 기간을 지정해서 채우기
 *
 * 받는 데 실패한 경기는 기존 기록을 그대로 둔다. 빈 값으로 덮어쓰지 않는다.
 */
import type { Day, Game } from "../src/lib/types.ts";
import { TEAMS } from "../src/lib/types.ts";
import { line, classify } from "../src/lib/stats.ts";
import { parseRelay } from "../src/lib/relay.ts";
import { dates, finder, loadDay, loadPlayers, saveDay, savePlayers } from "./store.ts";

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

interface Listed { G_ID: string; AWAY_NM: string; HOME_NM: string; GAME_STATE_SC: string; CANCEL_SC_ID: string }

async function collectDay(date: string): Promise<{ day: Day; failed: number }> {
  const day = loadDay(date);
  const list = (JSON.parse(await request("/ws/Main.asmx/GetKboGameList", { leId: "1", srId: "0", date: date.replaceAll("-", "") })).game ?? []) as Listed[];
  let failed = 0;
  for (const g of list) {
    const away = g.AWAY_NM.trim(), home = g.HOME_NM.trim();
    if (!TEAMS.includes(away as never) || !TEAMS.includes(home as never)) continue; // 올스타전 등
    if (String(g.CANCEL_SC_ID) !== "0" || g.GAME_STATE_SC === "4") { delete day[g.G_ID]; continue; } // 우천취소·노게임
    if (!["2", "3"].includes(g.GAME_STATE_SC) || day[g.G_ID]?.state === "종료") continue;
    try {
      const html = await request(`/Game/LiveTextView2.aspx?leagueId=1&seriesId=0&gameId=${g.G_ID}&gyear=${date.slice(0, 4)}`);
      const { pa, box } = parseRelay(html);
      const game: Game = { state: g.GAME_STATE_SC === "3" ? "종료" : "진행", away, home, pa, box };
      if (game.state === "종료") check(g.G_ID, game);
      if (pa.length >= (day[g.G_ID]?.pa.length ?? 0)) day[g.G_ID] = game;
    } catch (e) {
      failed++;
      console.warn(`  ${g.G_ID} 실패, 기존 기록 유지: ${(e as Error).message}`);
    }
  }
  return { day, failed };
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
  savePlayers(players);
  if (added) console.log(`새 선수 ${added}명 등록`);
}

const [from, to] = process.argv.slice(2);
if (from && !(/^\d{4}-\d\d-\d\d$/.test(from) && /^\d{4}-\d\d-\d\d$/.test(to ?? ""))) throw new Error("날짜는 2026-03-28 2026-05-17 형식으로 두 개를 넣어주세요.");
const days = new Set<string>();
if (from) for (let d = from; d <= to && d <= today; d = plus(d, 1)) days.add(d);
else {
  for (let i = 3; i >= 0; i--) days.add(plus(today, -i));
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
    if (Object.keys(r.day).length || dates(d.slice(0, 4)).includes(d)) if (saveDay(d, r.day)) changed.push(d);
  } catch (e) {
    failed++;
    console.warn(`  ${d} 일정 실패: ${(e as Error).message}`);
  }
}
if (changed.length) await register(changed);
console.log(`${days.size}일 조회, ${changed.length}일 갱신, 실패 ${failed}`);
if (failed && !changed.length) process.exitCode = 1; // 전부 실패하면 실행 기록에 실패로 남긴다
