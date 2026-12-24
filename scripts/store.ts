import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Day, Fixture, Pitcher, Player } from "../src/lib/types.ts";

export const DATA = join(import.meta.dirname, "..", "data");
const json = JSON.stringify;
const read = <T>(path: string, empty: T): T => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : empty);

export const loadPlayers = () => read<Record<string, Player>>(join(DATA, "players.json"), {});
export const savePlayers = (p: Record<string, Player>) =>
  writeFileSync(join(DATA, "players.json"), `{\n${Object.keys(p).sort().map((k) => `"${k}":${json(p[k])}`).join(",\n")}\n}\n`);
export const loadPitchers = () => read<Record<string, Pitcher>>(join(DATA, "pitchers.json"), {});
export const savePitchers = (p: Record<string, Pitcher>) =>
  writeFileSync(join(DATA, "pitchers.json"), `{\n${Object.keys(p).sort().map((k) => `"${k}":${json(p[k])}`).join(",\n")}\n}\n`);
/** 선발·라인업 예고. 며칠치만 두고 지난 날짜는 지운다 */
export const loadFixtures = () => read<Record<string, Fixture[]>>(join(DATA, "fixtures.json"), {});
export const saveFixtures = (f: Record<string, Fixture[]>) => writeFileSync(join(DATA, "fixtures.json"), `${JSON.stringify(f, null, 1)}\n`);
export const loadOfficial = (season: string) => read<Record<string, import("../src/lib/types.ts").Season>>(join(DATA, season, "official.json"), {});

export const seasons = () => readdirSync(DATA).filter((x) => /^\d{4}$/.test(x)).sort();
/** 시범경기는 pre 폴더에 따로 쌓아 정규시즌 기록과 섞이지 않게 한다 */
export const dates = (season: string, pre = false) => {
  const dir = join(DATA, season, pre ? "pre" : "days");
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, 10)).sort() : [];
};
const dayPath = (date: string, pre: boolean) => join(DATA, date.slice(0, 4), pre ? "pre" : "days", `${date}.json`);
export const loadDay = (date: string, pre = false) => read<Day>(dayPath(date, pre), {});
/** 타석 하나를 한 줄로 저장해서 깃 변경분이 작게 남는다. 바뀐 게 없으면 쓰지 않는다. */
export function saveDay(date: string, day: Day, pre = false): boolean {
  const body = `{\n${Object.keys(day).sort().map((id) => {
    const { state, away, home, box, pa, pit } = day[id];
    return `"${id}":{"state":${json(state)},"away":${json(away)},"home":${json(home)},"box":${json(box)},${pit ? `"pit":${json(pit)},` : ""}"pa":[\n${pa.map((r) => json(r)).join(",\n")}\n]}`;
  }).join(",\n")}\n}\n`;
  const path = dayPath(date, pre);
  if (existsSync(path) && readFileSync(path, "utf8") === body) return false;
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
  return true;
}

/** (시즌, 팀, 이름) → 선수 ID. 새 시즌에 아직 등록되지 않은 선수는 같은 팀의 지난 시즌 기록에서 찾는다. */
export function finder(players: Record<string, Player>) {
  const map = new Map<string, string>();
  for (const [id, p] of Object.entries(players)) for (const [s, ts] of Object.entries(p.teams)) for (const t of ts) map.set(`${s}|${t}|${p.name}`, id);
  return (season: string, team: string, name: string) => map.get(`${season}|${team}|${name}`) ?? map.get(`${+season - 1}|${team}|${name}`);
}
