"use client";

import { useEffect, useMemo, useState } from "react";
import type { Index, OutingCell, PitcherIndex, PitcherSummary, Role } from "@/lib/types";
import { baseDay, calendar, CALENDAR, era, restOf } from "@/lib/pitch";
import PitcherDetail from "./PitcherDetail";
import { HAND } from "./Games";
import { Calendar, ColorKey, day, FormTag, Logo, Starts } from "./ui";

type Sort = "season" | "recent" | "form" | "rest" | "name";
type Range = "series" | "week" | "recent";
const RANGES: [Range, string][] = [["series", "이번 시리즈"], ["week", "최근 7일"], ["recent", "최근 등판"]];
const IDLE_DAYS = 14;
const koreaToday = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);

let cache: PitcherIndex | null = null; // 투수 화면에서 돌아올 때 바로 그려서 보던 자리를 지킨다

const last = (v: number | null) => v ?? 999;
function order(list: PitcherSummary[], sort: Sort, range: Range, on: string) {
  // 시즌 성적은 가장 많이 던진 투수의 1/4도 안 되는 투수를 뒤로 보낸다
  const enough = Math.max(0, ...list.map((p) => p.season.outs)) / 4, thin = (p: PitcherSummary) => (sort === "season" && p.season.outs < enough ? 1 : 0);
  const key = (p: PitcherSummary) => (sort === "season" ? last(p.season.era) : sort === "recent" ? last(p[range].era) : sort === "form" ? -(p.form?.pct ?? -1) : sort === "rest" ? -restOf(p.outings, on).d3 : 0);
  return [...list].sort((a, b) => thin(a) - thin(b) || key(a) - key(b) || last(a.season.era) - last(b.season.era) || a.name.localeCompare(b.name, "ko"));
}
export const inRange = (p: PitcherSummary, range: Range, index: Index) => (x: OutingCell) =>
  range === "recent" || (range === "week" ? x.date >= index.weekFrom : x.date >= index.series[p.team].from && x.opp === index.series[p.team].opp);

interface Props { index: Index; team: string; teams: React.ReactNode; query: string; search: (q: string) => void; id: string; back: string }

export default function Pitchers({ index, team, teams, query, search, id, back }: Props) {
  const [data, setData] = useState(cache);
  const [failed, setFailed] = useState(false);
  const [role, setRole] = useState<Role>("선발");
  const [sort, setSort] = useState<Sort>("season");
  const [range, setRange] = useState<Range>("recent");
  useEffect(() => {
    if (cache) return;
    let live = true;
    fetch("/data/pitchers.json").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d) => { cache = d; if (live) setData(d); }, () => live && setFailed(true));
    return () => { live = false; };
  }, []);
  const on = baseDay(index.through, koreaToday());
  const sorting = role === "선발" && sort === "rest" ? "season" : sort;
  const [main, idle] = useMemo(() => {
    const q = query.trim(), limit = Date.parse(index.through) - IDLE_DAYS * 864e5;
    const list = (data?.players ?? []).filter((p) => (q ? p.name.includes(q) : (team === "전체" || p.team === team) && p.role === role));
    const old = (p: PitcherSummary) => Date.parse(p.last) < limit;
    return [order(list.filter((p) => !old(p)), sorting, range, on), order(list.filter(old), sorting, range, on)];
  }, [data, team, role, sorting, range, query, index, on]);

  if (failed) return <p className="empty">투수 기록을 불러오지 못했어요. 새로고침해보세요.</p>;
  if (!data) return <p className="empty">불러오는 중</p>;
  if (id) {
    const p = data.players.find((x) => x.id === id);
    return p ? <PitcherDetail key={id} p={p} index={index} back={back} on={on} /> : <p className="empty">이번 시즌 등판 기록이 없는 투수예요.</p>;
  }
  const sorts: [Sort, string][] = [["season", "시즌 ERA"], ["recent", "최근 ERA"], ["form", "폼"], ...(role === "불펜" ? [["rest", "3일 투구"] as [Sort, string]] : []), ["name", "이름"]];
  const sr = index.series[team], row = (p: PitcherSummary) => <Row key={p.id} p={p} range={range} index={index} on={on} />;
  return (
    <>
      {teams}
      <div className="tools">
        <div className="seg roles" role="group" aria-label="보직">{(["선발", "불펜"] as const).map((x) => <button key={x} aria-pressed={!query && role === x} onClick={() => { setRole(x); search(""); }}>{x}</button>)}</div>
        <div className="seg" role="group" aria-label="정렬">{sorts.map(([k, label]) => <button key={k} aria-pressed={sorting === k} onClick={() => setSort(k)}>{label}</button>)}</div>
        <input type="search" placeholder="투수 이름" aria-label="투수 이름 검색" value={query} onChange={(e) => search(e.target.value)} />
      </div>
      <div className="range">
        <div className="seg" role="group" aria-label="최근 범위">{RANGES.map(([k, label]) => <button key={k} aria-pressed={range === k} onClick={() => setRange(k)}>{label}</button>)}</div>
        <span>{range === "week" ? `${day(index.weekFrom)}~${day(index.through)}` : range === "series" ? (sr && !query ? `${sr.from === sr.to ? day(sr.from) : `${day(sr.from)}~${day(sr.to)}`} ${sr.opp}전` : "팀마다 가장 최근 시리즈") : `최근 ERA는 마지막 ${role === "선발" ? 5 : 10}번 등판 기준`}</span>
      </div>
      {(["선발", "불펜"] as const).filter((x) => (query.trim() ? main.some((p) => p.role === x) : role === x)).map((x) => <ColorKey key={x} role={x} note={x === "불펜" ? "칸 위는 이닝, 아래는 투구 수" : undefined} />)}
      <div className="head arm" aria-hidden="true"><span>투수</span><span>{role === "선발" || query ? "최근 등판과 휴식 (오른쪽이 최신)" : `최근 ${CALENDAR}일 (오른쪽이 최신)`}</span><span>최근 ERA</span><span>시즌 ERA</span><span>FIP</span><span>폼</span></div>
      {main.length ? <ul className="list">{main.map(row)}</ul> : !idle.length && <p className="empty">{data.players.length ? "조건에 맞는 투수가 없어요. 이름이나 팀을 바꿔보세요." : "아직 투수 기록이 없어요."}</p>}
      {idle.length > 0 && <details open={!!query}><summary>최근 {IDLE_DAYS}일 동안 등판이 없는 투수 {idle.length}명</summary><ul className="list">{idle.map(row)}</ul></details>}

      <section className="guide">
        <h2>보는 법</h2>
        <p><b>빨간 칸은 잘 던진 날, 파란 칸은 점수를 준 날이에요.</b> 선발은 6실점 이상이거나 4이닝을 못 채우고 4실점 이상이면 진한 파란색이에요. 불펜이 3이닝 이상 던지고 1실점이면 회색이에요.</p>
        <p><b>QS는 퀄리티스타트예요.</b> 선발이 6이닝 이상을 3자책 이하로 막은 경기를 말해요.</p>
        <p><b>불펜은 하루가 한 칸이에요.</b> 위가 이닝, 아래가 투구 수이고 빈칸은 안 던진 날이에요. 경기가 없던 날도 빈칸이에요.</p>
        <p><b>ERA는 실제로 내준 점수, FIP는 투수 혼자 책임지는 삼진, 볼넷·사구, 홈런만으로 계산한 점수예요.</b> FIP가 ERA보다 훨씬 높으면 수비나 운의 도움을 받았을 수 있고, 훨씬 낮으면 그 반대일 수 있어요. 리그 평균이 ERA와 같아지도록 맞춘 값이에요.</p>
        <p><b>폼은 자기 자신과 비교한 값이에요.</b> 최근 등판(선발 5번, 불펜 10번)에서 내준 점수와 피OPS를 반씩 합쳐, 그 투수의 같은 길이 모든 구간과 줄 세워서 봅니다. 상위 10%면 아주 좋음, 하위 10%면 많이 주춤이에요. 선발은 10번, 불펜은 25번 이상 던져야 판단해요.</p>
        <p><b>최근 흐름은 예측이 아니라 기록이에요.</b> 2026시즌으로 확인해보니 시즌 성적에 최근 등판을 더해도 다음 등판을 더 잘 맞히지 못했고, 불펜 연투 때 성적도 평소와 비슷했어요.</p>
        <p><b>휴식과 투구 수는 {day(on)} 경기 전 기준이에요.</b> 그날 이미 던졌으면 그 등판도 들어가요.</p>
      </section>
    </>
  );
}

export function Rest({ p, on }: { p: PitcherSummary; on: string }) {
  const r = restOf(p.outings, on), span = calendar(p.outings, on), days = new Set(p.outings.map((x) => x.date).filter((d) => span.includes(d)));
  return <span className="rest"><b className={r.tired ? "bad" : undefined}>{r.text}</b>{p.role === "불펜" && <> 3일 {r.d3}구, 7일 {r.d7}구, {CALENDAR}일 중 {days.size}번</>}</span>;
}

export const handTag = (p: PitcherSummary) => (p.hand && !/\([좌우]\)/.test(p.name) ? HAND[p.hand] : "");

function Row({ p, range, index, on }: { p: PitcherSummary; range: Range; index: Index; on: string }) {
  const l = p[range], s = p.season, saves = [s.s && `${s.s}세`, s.h && `${s.h}홀`].filter(Boolean).join(" ");
  return (
    <li><a className="row arm" href={`#p${p.id}`}>
      <span className="who"><Logo team={p.team} /><b>{p.name}</b><small>{[handTag(p), p.role === "선발" ? `${s.w}승 ${s.l}패` : saves].filter(Boolean).join(" ")}</small></span>
      {p.role === "선발" ? <Starts list={p.outings.slice(-5)} on={inRange(p, range, index)} /> : <Calendar list={p.outings} days={calendar(p.outings, on)} on={inRange(p, range, index)} />}
      <span className="flow pit-flow"><span>{p.streaks.map((x) => <b key={x.text} className={x.good ? "good" : "bad"}>{x.text}</b>)}</span><Rest p={p} on={on} /></span>
      <span className="num ops"><small>최근</small>{era(l.era)}</span>
      <span className="num sea"><small>시즌 ERA</small>{era(s.era)}</span>
      <span className="num avg"><small>FIP</small>{era(s.fip)}</span>
      <FormTag form={p.form} />
    </a></li>
  );
}
