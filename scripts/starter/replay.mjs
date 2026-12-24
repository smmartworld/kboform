// 비시즌에 화면을 체험할 수 있도록, 지난 시즌의 어느 날로 되돌린 데이터를 만든다.
import { readFileSync, writeFileSync } from 'node:fs';
import { offRoster, isoDay, dayNum } from '../../src/lib/engine.js';
import { TEAMS, loadRoster } from './lib.mjs';

export function replay(today) {
  const season = +today.slice(0, 4);
  const src = JSON.parse(readFileSync(new URL(`../../public/data/starter/season-${season}.json`, import.meta.url), 'utf8'));
  const roster = loadRoster(season);
  const yesterday = dayNum(today) - 1;
  const games = src.games
    // 먼 날짜 예측도 볼 수 있게 6주 뒤까지 담는다 (그때 미편성이던 경기도 일부 섞여 있다)
    .filter((g) => dayNum(g.date) <= yesterday + 43)
    .map((g) => {
      if (g.date < today) return g;
      const known = g.date === today; // 당일 선발은 예고돼 있었다
      return { ...g, status: '예정', as: null, hs: null, a: known && g.a.sp ? { sp: g.a.sp, pid: g.a.pid } : {}, h: known && g.h.sp ? { sp: g.h.sp, pid: g.h.pid } : {} };
    });
  const off = Object.fromEntries(TEAMS.map((t) => [t, Object.fromEntries(Object.entries(offRoster(roster, t, yesterday)).map(([n, d]) => [n, isoDay(d)]))]));
  writeFileSync(new URL('../../public/data/starter/replay.json', import.meta.url), JSON.stringify({ ...src, today, games, off, changes: [], rosterDate: isoDay(yesterday) }) + '\n');
}
