import assert from "node:assert/strict";
import { test } from "node:test";
import { Book, outsOf, sixMan } from "../../src/lib/book.ts";
import { dayNum, isoDay } from "../../src/lib/engine.js";
import type { SeasonFile, SGame } from "../../src/lib/starter-types.ts";
import { readJson } from "./lib.mjs";

const { weights } = readJson("data/starter/model.json");
/** 월요일마다 쉬는 삼성 일정. names는 치른 경기의 선발, 뒤에 future경기가 남아 있다 */
function season(names: string[], future: number, fixed: Record<number, string> = {}, pre: SGame[] = []): SeasonFile {
  const games: SGame[] = [];
  for (let d = dayNum("2027-04-06"); games.length < names.length + future; d++) {
    if (new Date(d * 864e5).getUTCDay() === 1) continue;
    const i = games.length, done = i < names.length, sp = done ? names[i] : fixed[i - names.length];
    games.push({ id: `g${i}`, date: isoDay(d), no: 0, time: "18:30", venue: "대구", away: "LG", home: "삼성", status: done ? "종료" : "예정", as: done ? 1 : null, hs: done ? 2 : null, a: {}, h: sp ? { sp, pid: sp, ...(done && { ip: "6", tbf: 24, er: 2, h: 5, bb: 2, k: 5, hr: 1, np: 90 }) } : {} });
  }
  return { season: 2027, games, pre, off: {}, accuracy: null, rosterDate: null, changes: [] };
}
const five = [..."가나다라마"], laps = (l: string[], n: number) => Array.from({ length: n }, (_, i) => l[i % l.length]);
const open = (f: SeasonFile) => new Book(f, [], weights, f.games.find((g) => g.status === "예정")!.date, null);

test("순번대로 도는 로테이션에는 표시가 없다", () => {
  const b = open(season(laps(five, 25), 5)), r = b.rotation("삼성", b.today);
  assert.deepEqual(r.next.map((c) => c.name), five);
  assert.ok(r.next.every((c) => !c.odd));
});
test("한 명을 건너뛰면 그 자리만 표시하고, 당겨진 뒤 순번은 표시하지 않는다", () => {
  const b = open(season(laps(five, 25), 4, { 0: "나", 1: "다", 2: "라", 3: "마" }));
  assert.deepEqual(b.rotation("삼성", b.today).next.map((c) => c.odd), [true, false, false, false]);
});
test("대체 선발이 들어온 자리만 표시한다", () => {
  const b = open(season(laps(five, 25), 5, { 0: "가", 1: "나", 2: "새", 3: "라", 4: "마" }));
  assert.deepEqual(b.rotation("삼성", b.today).next.map((c) => c.odd), [false, false, true, false, false]);
});
test("하루 끼어든 뒤 원래 순번이 이어지면 끼어든 자리만 표시한다", () => {
  const b = open(season(laps(five, 25), 5, { 0: "가", 1: "새", 2: "나", 3: "다", 4: "라" }));
  assert.deepEqual(b.rotation("삼성", b.today).next.map((c) => c.odd), [false, true, false, false, false]);
});
test("6선발은 여섯 경기 만에 돌아올 때만, 자리만 바뀐 5선발은 아니다", () => {
  assert.equal(sixMan(laps([...five, "바"], 24)), true);
  assert.equal(sixMan(laps(five, 25)), false);
  assert.equal(sixMan([...laps(five, 20), "새", "나", "다", "라", "마", "새"]), false);
});
test("개막 직후에는 예고 선발만 보여주고 표시하지 않는다", () => {
  const b = open(season(["가", "나"], 5, { 0: "다" })), r = b.rotation("삼성", b.today);
  assert.deepEqual(r.next.map((c) => c.name), ["다", null, null, null, null]);
  assert.ok(r.next.every((c) => !c.odd) && !r.flags.length);
});
test("시범경기는 달력에만 나오고 기록과 예측에는 들어가지 않는다", () => {
  const file = season(laps(five, 25), 5), pre: SGame = { ...file.games[0], id: "p", date: "2027-03-14", pre: true, h: { ...file.games[0].h, er: 99 } };
  const a = open(file), b = open({ ...file, pre: [pre] });
  assert.equal(b.calendar("삼성").get("2027-03-14")?.id, "p");
  assert.deepEqual(b.stats("삼성", "가", "2027-12-31"), a.stats("삼성", "가", "2027-12-31"));
  assert.deepEqual(b.rotation("삼성", b.today), a.rotation("삼성", a.today));
});
test("우천취소를 가정하면 그 경기가 빠지고 순번이 밀린다", () => {
  const f = season(laps(five, 25), 5), b = new Book(f, [{ team: "삼성", type: "우천취소", date: f.games[25].date, local: true }], weights, f.games[25].date, null);
  assert.equal(b.rotation("삼성", b.today).next[0].id, "g26");
  assert.equal(b.rotation("삼성", b.today).next[0].name, "가");
});
test("선발을 바꿔 가정하면 선수 번호도 바뀐 투수의 것이다", () => {
  const f = season(laps(five, 25), 5, { 0: "가" }), b = new Book(f, [{ team: "삼성", type: "선발 지정", player: "다", date: f.games[25].date, local: true }], weights, f.games[25].date, null);
  const s = b.starter(b.get("g25")!, "h");
  assert.deepEqual([s.name, s.pid, s.kind], ["다", "다", "local"]);
});
test("이닝 표기", () => { assert.deepEqual(["5", "4 1/3", "2/3", "5⅔", ""].map(outsOf), [15, 13, 2, 17, 0]); });
test("상대 팀 전적은 그 팀을 상대한 등판만 센다", () => {
  const f = season(laps(five, 25), 5);
  for (const i of [0, 5]) f.games[i] = { ...f.games[i], away: "두산" };
  const b = open(f);
  assert.deepEqual(b.against("삼성", "가", "두산", b.today), { n: 2, outs: 36, era: 3 });
  assert.equal(b.against("삼성", "나", "두산", b.today).n, 0);
});
test("개막 직후에는 시범경기 추정을 쓰고, 5경기를 치르면 쓰지 않는다", () => {
  const guess = (g: SGame) => [g.id, { pick: "나", ranked: [{ name: "나", p: 0.6, rest: 5, date: "2027-03-30", outs: 12 }, { name: null, p: 0.1 }] }];
  const f = season(["가"], 4); f.opening = { 삼성: { pids: { 나: "77" }, games: Object.fromEntries(f.games.slice(1).map(guess)) } };
  const b = open(f), s = b.starter(b.get("g1")!, "h");
  assert.deepEqual([s.name, s.pid, s.kind, s.spring, s.p], ["나", "77", "pred", true, 0.6]);
  assert.equal(b.rotation("삼성", b.today).ready, false);
  const late = season(laps(five, 25), 5); late.opening = { 삼성: { pids: {}, games: Object.fromEntries(late.games.slice(25).map(guess)) } };
  const l = open(late);
  assert.equal(l.starter(l.get("g25")!, "h").spring, undefined);
});
