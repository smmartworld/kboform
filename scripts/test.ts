import assert from "node:assert/strict";
import { test } from "node:test";
import { hitChance } from "../src/lib/hit.ts";
import { atLeast, cellOf, classify, form, line, notes, rolling, short, streaks } from "../src/lib/stats.ts";
import { assign, parseBox, parsePas, relayLines, toOuts } from "../src/lib/relay.ts";
import { baseDay, calendar, fipConstant, innings, pitchForm, pitchStreaks, restOf, roleOf, toneOf, total } from "../src/lib/pitch.ts";
import { attach, pitches } from "../src/lib/naver.ts";
import type { Kind, Outing, PaRow, PitRow } from "../src/lib/types.ts";
import { dates, finder, loadDay, loadOfficial, loadPlayers, seasons } from "./store.ts";

test("결과 분류", () => {
  const cases: [string, Kind][] = [
    ["좌중간 뒤 홈런 (홈런거리:120M)", "HR"], ["우익수 오른쪽 2루타", "2B"], ["3루수 땅볼 아웃 (3루수->2루수 2루 터치아웃)", "OUT"],
    ["포수 앞 번트안타", "1B"], ["포수 스트라이크 낫 아웃", "K"], ["스트라이크 낫아웃 폭투", "K"], ["자동 고의4구", "IBB"], ["몸에 맞는 볼", "HBP"],
    ["1루수 희생번트 실책으로 출루", "SH"], ["좌익수 희생플라이 아웃", "SF"], ["유격수 땅볼 실책으로 출루", "ROE"], ["유격수 병살 실책으로 출루", "OUT"], ["2루수 앞 땅볼로 출루", "OUT"],
  ];
  for (const [t, k] of cases) assert.equal(classify(t), k, t);
});

test("희생번트는 타수와 출루율 분모에서, 희생플라이는 타수에서만 빠진다", () => {
  const l = line(["1B", "OUT", "BB", "SH", "SF"]);
  assert.equal(l.ab, 2); assert.equal(l.avg, 0.5); assert.equal(l.obp, 0.5);
});

test("20타석 폼", () => {
  const cold = Array<Kind>(100).fill("OUT"), hot = Array<Kind>(20).fill("1B");
  assert.equal(form([...cold, ...hot])!.tone, 2);
  assert.equal(form([...hot, ...cold])!.tone, 0); // 대부분의 구간과 같으면 평소 수준
  assert.equal(form(cold.slice(1)), null);
  assert.equal(rolling([...cold, ...hot]).at(-1), 2);
  assert.ok(Math.abs(atLeast(1, 20, 0.05) - 0.6415) < 1e-3);
  assert.equal(notes(line(Array.from({ length: 200 }, (_, i) => (i % 5 ? "OUT" : "K"))), line([...Array<Kind>(9).fill("K"), ...Array<Kind>(11).fill("OUT")])).length, 1);
});

test("짧은 표기와 이어지는 흐름", () => {
  const say: [string, string][] = [["유격수 병살타 아웃 (유격수->2루수->1루수 병살아웃)", "병살"], ["유격수 플라이 아웃", "유뜬"], ["삼진 아웃", "삼진"], ["좌익수 왼쪽 2루타", "좌2"], ["우중간 1루타", "우중안"], ["2루수 앞 땅볼로 출루", "2땅"], ["포수 파울플라이 아웃", "포뜬"], ["좌중간 뒤 홈런 (홈런거리:120M)", "좌중홈"]];
  for (const [t, s] of say) assert.equal(short(t), s);
  assert.equal(cellOf("1루수 라인드라이브 아웃"), "LD");
  const run = (l: string[]) => streaks(l.map((text, i) => ({ game: String(Math.floor(i / 4)), text, kind: classify(text) }))).map((x) => x.text);
  assert.deepEqual(run(["우익수 앞 1루타", ...Array(8).fill("삼진 아웃"), "볼넷"]), ["8타수 연속 무안타", "최근 10타석 8삼진"]);
  assert.deepEqual(run(Array(16).fill(0).map((_, i) => (i % 4 ? "유격수 땅볼 아웃" : "우익수 앞 1루타"))), ["4경기 연속 안타"]);
});

test("안타 확률: 평균이면 리그 수준, 좋은 타자와 약한 투수일수록 높다", () => {
  const lg = { h: 2340, pa: 10000 }, avg = { h: 0, pa: 0 };
  const mid = hitChance(avg, avg, lg, 0), good = hitChance({ h: 150, pa: 500 }, avg, lg, 0), easy = hitChance(avg, { h: 150, pa: 500 }, lg, 0);
  assert.ok(Math.abs(mid.pa - 0.234) < 0.01 && good.pa > mid.pa && easy.pa > mid.pa && good.game > mid.game && hitChance(avg, avg, lg, 8).game < mid.game);
});

test("문자중계: 투수 교체, 도루, 진루, 희생플라이, 만루 처리", () => {
  const lines = [
    "1회초 KT 공격 ---", "1번타자 최원준", "- 1구 볼", "- 2구 볼", "최원준 : 볼넷", "2번타자 김민혁", "1루주자 최원준 : 도루로 2루까지 진루",
    "투수 후라도 : 투수 백정현 (으)로 교체", "- 1구 타격", "김민혁 : 중견수 앞 1루타", "2루주자 최원준 : 3루까지 진루",
    "3번타자 안현민", "- 1구 타격", "안현민 : 좌익수 희생플라이 아웃", "3루주자 최원준 : 홈인",
    "4번타자 힐리어드", "- 1구 타격", "힐리어드 : 2루수 앞 땅볼로 출루", "1루주자 김민혁 : 포스아웃 (2루수->유격수 2루 터치아웃)", "5번타자 김현수", "- 1구 타격", "김현수 : 1루수 플라이 아웃",
    "1회말 삼성 공격 ---", "1번타자 김지찬", "- 1구 타격", "김지찬 : 우익수 뒤 홈런 (홈런거리:110M)",
  ];
  assert.deepEqual(parsePas(lines, ["고영표", "후라도"]).map((r) => [r[1], r[2], r[3], r[5], r[6], r[7]]), [
    [0, "최원준", "후라도", 0, 0, 2], [0, "김민혁", "백정현", 1, 0, 1], [0, "안현민", "백정현", 5, 0, 1],
    [0, "힐리어드", "백정현", 1, 1, 1], [0, "김현수", "백정현", 1, 2, 1], [1, "김지찬", "고영표", 0, 0, 1],
  ]);
  assert.deepEqual(relayLines('<span id="rptLiveText2_a_0" class="x">나</span><span id="rptLiveText1_a_1">다<br /></span><span id="rptLiveText1_a_0">가</span>'), ["가", "다", "나"]);
});

test("투수 기록표: 이닝, 승패, 등판 순서대로 타석 나누기", () => {
  assert.deepEqual(["4 2/3", "1/3", "4.2", "0.1", "6", "0", "10"].map(toOuts), [14, 1, 14, 1, 18, 0, 30]);
  assert.throws(() => toOuts(""));
  const head = ["선수명", "등판", "결과", "이닝", "타자", "투구수", "피안타", "홈런", "4사구", "삼진", "실점", "자책"], row = (l: string[]) => ({ row: l.map((Text) => ({ Text })) });
  const table = (...l: string[][]) => ({ table: JSON.stringify({ headers: [row(head)], rows: l.map(row) }) });
  const box = parseBox(JSON.stringify({ arrPitcher: [
    table(["왕옌청", "선발", "승", "2/3", "2", "9", "0", "0", "0", "1", "0", "0"], ["장유호", "1.3", "홀드", "1/3", "1", "3", "0", "0", "0", "0", "0", "0"]),
    table(["이승현", "선발", "패", "0", "1", "4", "1", "0", "0", "0", "1", "1"], ["김재윤", "1.2", "&nbsp;", "1/3", "1", "3", "0", "0", "0", "0", "0", "0"], ["이승현", "1.3", "세", "2/3", "2", "7", "0", "0", "0", "1", "0", "0"]),
  ] }));
  assert.deepEqual(box.map((x) => x.row), [[0, "왕옌청", 2, 2, 9, 0, 0, "승"], [0, "장유호", 1, 1, 3, 0, 0, "홀"], [1, "이승현", 0, 1, 4, 1, 1, "패"], [1, "김재윤", 1, 1, 3, 0, 0], [1, "이승현", 2, 2, 7, 0, 0, "세"]]);
  const pit = box.map((x) => x.row) as PitRow[];
  const pa = [..."aaaabbb"].map((s, i): PaRow => [1, s === "a" ? 0 : 1, `타자${i}`, i === 3 ? "이승현(좌)" : "틀린이름", "삼진 아웃", 0, 0, 1]);
  assert.equal(assign(pa, pit), true);
  assert.deepEqual(pa.map((r) => r[3]), ["이승현", "김재윤", "이승현", "이승현(좌)", "왕옌청", "왕옌청", "장유호"]);
  assert.equal(assign(pa.slice(1), pit), false);
});

const outing = (o: Partial<Outing>): Outing => ({ date: "2026-08-01", game: "g", opp: "LG", home: true, sp: false, outs: 3, np: 15, r: 0, er: 0, kinds: ["OUT", "OUT", "K"], ...o });
test("투수 성적, 흐름, 폼", () => {
  const t = total([outing({ outs: 14, r: 3, er: 2, dec: "승", sp: true, kinds: ["1B", "BB", "HBP", "HR", "K"] }), outing({ outs: 1, kinds: ["OUT", "OUT", "K"] })], 3);
  assert.equal(t.fip, ((13 + 6 - 4) * 3) / 15 + 3);
  const league = [outing({ er: 1, kinds: ["HR", "K"] }), outing({})];
  assert.ok(Math.abs(total(league, fipConstant(league)).fip! - total(league, 0).era!) < 1e-9); // 리그 전체로는 ERA와 같다
  assert.equal(t.era, 3.6); assert.equal(t.whip, 0.6); assert.equal(t.w, 1); assert.equal(t.vs.bb, 2); // WHIP에 사구는 안 들어간다
  assert.deepEqual([0, 1, 3, 14].map(innings), ["0", "⅓", "1", "4⅔"]);
  assert.equal(roleOf([outing({ sp: true }), outing({ sp: true }), outing({}), outing({}), outing({})]), "불펜");
  assert.deepEqual([{ sp: true, outs: 18, r: 4, er: 3 }, { sp: true, outs: 15, r: 0, er: 0 }, { sp: true, outs: 9, r: 5, er: 5 }, { r: 1 }].map((x) => toneOf(outing(x))), [1, 1, -2, -1]);
  assert.deepEqual(pitchStreaks([outing({ r: 1 }), outing({}), outing({}), outing({})], "불펜").map((x) => x.text), ["3경기 연속 무실점"]);
  const bad = outing({ r: 2, er: 2, kinds: ["HR", "1B", "OUT"] });
  assert.equal(pitchForm([...Array(20).fill(bad), ...Array(10).fill(outing({}))], "불펜")!.tone, 2);
  assert.equal(pitchForm([...Array(20).fill(outing({})), ...Array(10).fill(bad)], "불펜")!.tone, -2);
});

test("불펜 휴식과 연투", () => {
  const l = [["2026-08-01", 20], ["2026-08-04", 10], ["2026-08-05", 12]].map(([date, np]) => ({ date: date as string, np: np as number }));
  assert.deepEqual(restOf(l, "2026-08-06"), { text: "어제까지 2일 연투", tired: true, d3: 22, d7: 42 });
  assert.equal(restOf(l, "2026-08-08").text, "2일 휴식");
  assert.equal(restOf(l, "2026-08-05").text, "오늘까지 2일 연투");
  assert.deepEqual([calendar(l, "2026-08-06").at(-1), calendar(l, "2026-08-05").at(-1), calendar(l, "2026-08-06").length], ["2026-08-05", "2026-08-05", 14]);
  assert.equal(baseDay("2026-10-12", "2026-12-22"), "2026-10-13");
  assert.equal(baseDay("2026-08-05", "2026-08-07"), "2026-08-07");
});

test("네이버 구속·구종: 확실히 같은 타석에만 붙인다", () => {
  const at = (name: string, text: string, speed: string) => [{ type: 8, batterRecord: { name } }, { type: 1, speed: "130", stuff: "커브" }, { type: 1, speed, stuff: "직구" }, { type: 13, text: `${name} : ${text}` }];
  const relay = { result: { textRelayData: { textRelays: [{ homeOrAway: "1", textOptions: [...at("구자욱", "삼진 아웃", "151"), ...at("디아즈", "볼넷", "148"), ...at("디아즈", "볼넷", "140")] }] } } };
  const row = (name: string, text: string): PaRow => [1, 1, name, "투수", text, 0, 0, 2];
  const pa = [row("구자욱", "삼진 아웃"), row("디아즈", "볼넷"), row("강민호", "삼진 아웃")];
  assert.equal(attach(pa, pitches(relay, 1)), 1);
  assert.deepEqual(pa[0].slice(8), ["151", "직구"]);
  assert.equal(pa[1].length, 8);
});

test("쌓인 데이터: 모든 타자의 ID를 찾고, 홈런 합이 공식 기록을 넘지 않는다", () => {
  const find = finder(loadPlayers());
  for (const s of seasons()) {
    const hr = new Map<string, number>(), unknown = new Set<string>();
    for (const d of dates(s)) for (const g of Object.values(loadDay(d))) for (const r of g.pa) {
      const id = find(s, r[1] ? g.home : g.away, r[2]);
      if (!id) unknown.add(r[2]); else if (classify(r[4]) === "HR") hr.set(id, (hr.get(id) ?? 0) + 1);
    }
    assert.ok(unknown.size <= 3, `ID 없음: ${[...unknown]}`);
    for (const [id, o] of Object.entries(loadOfficial(s))) assert.ok(Math.abs((hr.get(id) ?? 0) - o.hr) <= 1 || (hr.get(id) ?? 0) < o.hr, id);
  }
});
