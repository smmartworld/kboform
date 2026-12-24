"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Index, Line, Summary } from "@/lib/types";
import { TEAMS } from "@/lib/types";
import Detail from "./Detail";
import { AssumeBar } from "./Assume";
import Games from "./Games";
import Pitchers from "./Pitchers";
import Rotation from "./Rotation";
import { day, Flow, FormTag, Logo, rate, store, Strip } from "./ui";
import { useStarter } from "./useStarter";

type Sort = "recent" | "form" | "season" | "order" | "name";
const SORTS: [Sort, string][] = [["season", "시즌 OPS"], ["recent", "최근 OPS"], ["form", "폼"], ["order", "타순"], ["name", "이름"]];
type Range = "series" | "week" | "recent";
const RANGES: [Range, string][] = [["series", "이번 시리즈"], ["week", "최근 7일"], ["recent", "20타석"]];
const POS = ["전체", "포수", "내야수", "외야수"];
const IDLE_DAYS = 14;

const key: Record<Exclude<Sort, "name" | "order">, (p: Summary, r: Range) => number> = {
  recent: (p, r) => p[r].ops ?? -1, form: (p) => p.form?.pct ?? -1, season: (p) => p.season.ops ?? -1,
};
const order = (list: Summary[], sort: Sort, r: Range) => {
  // 시즌 OPS는 타석이 가장 많은 타자의 1/4도 안 되는 타자를 뒤로 보낸다
  const enough = Math.max(0, ...list.map((p) => p.pa)) / 4, thin = (p: Summary) => (sort === "season" && p.pa < enough ? 1 : 0);
  return [...list].sort((a, b) => thin(a) - thin(b) || (sort === "name" ? 0 : sort === "order"
    ? TEAMS.indexOf(a.team as never) - TEAMS.indexOf(b.team as never) || (a.order ?? 99) - (b.order ?? 99) || key.season(b, r) - key.season(a, r)
    : key[sort](b, r) - key[sort](a, r)) || a.name.localeCompare(b.name, "ko"));
};

export default function App({ index }: { index: Index }) {
  const [team, setTeam] = useState("삼성");
  const [sort, setSort] = useState<Sort>("season");
  const [range, setRange] = useState<Range>("recent");
  const [pos, setPos] = useState("전체");
  const [query, setQuery] = useState("");
  const [trial, setTrial] = useState(false);
  const [hash, setHash] = useState<string | null>(null); // 주소를 읽기 전에는 null
  // 화면별 스크롤 위치. 선수 화면에서 돌아오면 보던 자리로 간다
  const scroll = useRef<Record<string, number>>({});

  useEffect(() => {
    const read = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (h === "trial") { setTrial(true); location.replace("#games/2026-08-19"); return; } // 체험 화면으로 바로 가는 주소
      setHash(h.replace(/^game(?=\/|$)/, "games").replace(/^accuracy$/, "rotation/accuracy")); // 선발누구의 옛 주소도 받는다
    };
    const saved = store.get("team");
    if (saved && (saved === "전체" || TEAMS.includes(saved as never))) setTeam(saved); // eslint-disable-line react-hooks/set-state-in-effect
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const [page, date, game, tab, bat] = (hash ?? "").split("/");
  const player = index.players.find((p) => p.id === page) ?? null;
  const pitcher = /^p\d+$/.test(page) ? page.slice(1) : "";
  const view = player ? player.id : pitcher ? page : page === "batters" || page === "pitchers" || page === "rotation" ? page : "games"; // 첫 화면은 경기
  useEffect(() => { scrollTo(0, scroll.current[view] ?? 0); }, [view]);

  const starter = useStarter(index, view === "games" ? date : undefined, trial);
  const [fan, setFan] = useState("삼성"); // 팀 목록에서 '전체'를 골라도 응원팀은 남는다
  if (team !== "전체" && fan !== team) setFan(team);

  const [from, setFrom] = useState("batters"); // 선수 링크로 바로 들어오면 타자 목록으로 돌아간다
  if (hash !== null && !player && !pitcher && from !== hash) setFrom(hash); // 선수 화면의 '뒤로'가 갈 곳

  const groups = useMemo(() => {
    const q = query.trim(), limit = Date.parse(index.through) - IDLE_DAYS * 864e5;
    const list = index.players.filter((p) => (q ? p.name.includes(q) : team === "전체" || p.team === team) && (pos === "전체" || p.pos === pos));
    const idle = (p: Summary) => Date.parse(p.last) < limit, few = (p: Summary) => p.recent.pa < 20;
    return {
      main: order(list.filter((p) => !idle(p) && !few(p)), sort, range),
      few: order(list.filter((p) => !idle(p) && few(p)), sort, range),
      idle: order(list.filter(idle), sort, range),
    };
  }, [index, team, sort, range, pos, query]);

  const pick = (t: string) => { setTeam(t); setQuery(""); store.set("team", t); };
  const row = (p: Summary) => <Row key={p.id} p={p} range={range} rank={sort === "order" ? p.order ?? 0 : undefined} />;

  const teams = (
    <div className="teams" role="group" aria-label="팀 선택">
      {["전체", ...TEAMS].map((t) => (
        <button key={t} aria-pressed={!query && team === t} onClick={() => pick(t)}>{t !== "전체" && <Logo team={t} />}<span>{t}</span></button>
      ))}
    </div>
  );

  return (
    <>
      <header className="top"><div className="wrap">
        <a className="brand" href="#">크보폼체크</a>
        <nav aria-label="화면"><a href="#games" aria-current={view === "games" ? "page" : undefined}>경기</a><a href="#batters" aria-current={player || view === "batters" ? "page" : undefined}>타자</a><a href="#pitchers" aria-current={pitcher || view === "pitchers" ? "page" : undefined}>투수</a><a href="#rotation" aria-current={view === "rotation" ? "page" : undefined}>로테이션</a></nav>
        <span className="asof">{index.season} 정규시즌, {day(index.through)} 경기까지</span>
      </div></header>
      <AssumeBar state={starter} />
      <main className="wrap" onClickCapture={(e) => { if ((e.target as Element).closest("a.row, a.name, a.turn, .cand a")) scroll.current[view] = scrollY; }}>
        {player ? <Detail key={player.id} p={player} index={index} back={from} /> : view === "games" ? <Games index={index} state={starter} team={fan} pickTeam={pick} date={date} id={game} tab={tab} pick={bat} startTrial={() => { setTrial(true); location.hash = "games/2026-08-19"; }} endTrial={() => { setTrial(false); location.hash = "games"; }} />
          : view === "rotation" ? <Rotation state={starter} team={fan} sub={date} />
          : view === "pitchers" || pitcher ? <Pitchers index={index} team={team} teams={teams} query={query} search={setQuery} id={pitcher} back={from} /> : (
          <>
            {teams}
            <div className="tools">
              <div className="seg" role="group" aria-label="정렬">
                {SORTS.map(([k, label]) => <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)}>{label}</button>)}
              </div>
              <select aria-label="포지션" value={pos} onChange={(e) => setPos(e.target.value)}>{POS.map((x) => <option key={x} value={x}>{x === "전체" ? "모든 포지션" : x}</option>)}</select>
              <input type="search" placeholder="선수 이름" aria-label="선수 이름 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>

            <div className="range">
              <div className="seg" role="group" aria-label="최근 범위">
                {RANGES.map(([k, label]) => <button key={k} aria-pressed={range === k} onClick={() => setRange(k)}>{label}</button>)}
              </div>
              <span>{range === "week" ? `${day(index.weekFrom)}~${day(index.through)}` : range === "series" ? (team !== "전체" && !query && index.series[team] ? `${span(index.series[team])} ${index.series[team].opp}전` : "팀마다 가장 최근 시리즈") : "선수마다 마지막 20타석"}</span>
            </div>

            <div className="head" aria-hidden="true"><span>타자</span><span>최근 20타석 (오른쪽이 최신)</span><span>타율</span><span>최근 OPS</span><span>시즌 OPS</span><span>폼</span></div>
            {groups.main.length ? <ul className="list">{groups.main.map(row)}</ul>
              : !(groups.few.length + groups.idle.length) && <p className="empty">조건에 맞는 타자가 없어요. 이름이나 포지션을 바꿔보세요.</p>}
            {[["아직 20타석이 안 된 타자", groups.few], [`최근 ${IDLE_DAYS}일 동안 타석이 없는 타자`, groups.idle]].map(([title, l]) => (l as Summary[]).length > 0 && (
              <details key={title as string} open={!!query}><summary>{title as string} {(l as Summary[]).length}명</summary><ul className="list">{(l as Summary[]).map(row)}</ul></details>
            ))}

            <section className="guide">
              <h2>보는 법</h2>
              <ul className="legend">
                <li><Strip kinds={["HR"]} /> 홈런</li><li><Strip kinds={["2B", "3B"]} /> 2·3루타</li><li><Strip kinds={["1B"]} /> 단타</li>
                <li><Strip kinds={["BB", "HBP"]} /> 볼넷, 사구</li><li><Strip kinds={["K"]} /> 삼진</li><li><Strip kinds={["GB", "FB", "LD"]} /> 땅볼, 뜬공, 직선타</li><li><Strip kinds={["DP"]} /> 병살</li>
              </ul>
              <p><b>폼은 자기 자신과 비교한 값이에요.</b> 그 타자의 모든 20타석 구간 OPS를 줄 세워서 지금이 어디쯤인지 봅니다. 상위 10%면 아주 좋음, 30%까지 좋음, 하위 30%부터 주춤, 하위 10%면 많이 주춤이에요. 100타석을 넘긴 타자만 판단해요.</p>
              <p><b>타순은 팀의 가장 최근 선발 라인업이에요.</b> 라인업에 없던 타자는 그 아래에 시즌 OPS순으로 나와요.</p>
              <p><b>최근 흐름은 재미로, 안타 확률은 경기 탭에서 보세요.</b> 2026시즌으로 확인해보니 다음 타석의 안타는 시즌 실력과 상대 투수로 볼 때 가장 잘 맞았고, 최근 5·10·20타석 성적을 더해도 나아지지 않았어요.</p>
            </section>
          </>
        )}
      </main>
      <footer className="wrap foot"><span>데이터: KBO, {day(index.through)} 경기까지</span>{starter.info && <span>{new Date(starter.info.updatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })} 갱신</span>}<a href="https://github.com/smmartworld/kboform/actions/workflows/change.yml">선발 변동 등록</a></footer>
    </>
  );
}

const span = (s: { from: string; to: string }) => (s.from === s.to ? day(s.from) : `${day(s.from)}~${day(s.to)}`);

function Row({ p, range, rank }: { p: Summary; range: Range; rank?: number }) {
  const l: Line = p[range];
  return (
    <li><a className="row" href={`#${p.id}`}>
      <span className="who">{rank !== undefined && <i className="ord">{rank || ""}</i>}<Logo team={p.team} /><b>{p.name}</b><small>{p.no !== null && <span className="no">No.{p.no}</span>}{p.pos}</small></span>
      <Strip kinds={p.strip} on={l.pa} />
      <Flow streaks={p.streaks} lately={p.lately} />
      <span className="num avg"><small>타율</small>{rate(l.avg)}</span>
      <span className="num ops"><small>최근</small>{rate(l.ops)}</span>
      <span className="num sea"><small>시즌</small>{rate(p.season.ops)}</span>
      <FormTag form={p.form} />
    </a></li>
  );
}
