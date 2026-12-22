"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Index, Summary } from "@/lib/types";
import { TEAMS } from "@/lib/types";
import Detail from "./Detail";
import Games from "./Games";
import { day, FormTag, Logo, rate, Strip } from "./ui";

type Sort = "recent" | "form" | "season" | "order" | "name";
const SORTS: [Sort, string][] = [["recent", "최근 20타석"], ["form", "폼"], ["season", "시즌"], ["order", "타순"], ["name", "이름"]];
const POS = ["전체", "포수", "내야수", "외야수"];
const IDLE_DAYS = 14;

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저 */ } },
};
const key: Record<Exclude<Sort, "name" | "order">, (p: Summary) => number> = {
  recent: (p) => p.recent.ops ?? -1, form: (p) => p.form?.pct ?? -1, season: (p) => p.season.ops ?? -1,
};
const order = (list: Summary[], sort: Sort) =>
  [...list].sort((a, b) => (sort === "name" ? 0 : sort === "order"
    ? TEAMS.indexOf(a.team as never) - TEAMS.indexOf(b.team as never) || (a.order ?? 99) - (b.order ?? 99) || key.recent(b) - key.recent(a)
    : key[sort](b) - key[sort](a)) || a.name.localeCompare(b.name, "ko"));

export default function App({ index }: { index: Index }) {
  const [team, setTeam] = useState("삼성");
  const [sort, setSort] = useState<Sort>("recent");
  const [pos, setPos] = useState("전체");
  const [query, setQuery] = useState("");
  const [hash, setHash] = useState("");
  // 화면별 스크롤 위치. 선수 화면에서 돌아오면 보던 자리로 간다
  const scroll = useRef<Record<string, number>>({});

  useEffect(() => {
    const read = () => setHash(location.hash.slice(1));
    const saved = store.get("team");
    if (saved && (saved === "전체" || TEAMS.includes(saved as never))) setTeam(saved); // eslint-disable-line react-hooks/set-state-in-effect
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const [page, date, game, bat] = hash.split("/");
  const player = index.players.find((p) => p.id === page) ?? null;
  const view = player ? player.id : page === "games" ? "games" : "";
  useEffect(() => { scrollTo(0, scroll.current[view] ?? 0); }, [view]);

  const [from, setFrom] = useState("");
  if (!player && from !== hash) setFrom(hash); // 선수 화면의 '뒤로'가 갈 곳

  const groups = useMemo(() => {
    const q = query.trim(), limit = Date.parse(index.through) - IDLE_DAYS * 864e5;
    const list = index.players.filter((p) => (q ? p.name.includes(q) : team === "전체" || p.team === team) && (pos === "전체" || p.pos === pos));
    const idle = (p: Summary) => Date.parse(p.last) < limit, few = (p: Summary) => p.recent.pa < 20;
    return {
      main: order(list.filter((p) => !idle(p) && !few(p)), sort),
      few: order(list.filter((p) => !idle(p) && few(p)), sort),
      idle: order(list.filter(idle), sort),
    };
  }, [index, team, sort, pos, query]);

  const pick = (t: string) => { setTeam(t); setQuery(""); store.set("team", t); };
  const row = (p: Summary) => <Row key={p.id} p={p} rank={sort === "order" ? p.order ?? 0 : undefined} />;

  return (
    <>
      <header className="top"><div className="wrap">
        <a className="brand" href="#">20타석 분석기</a>
        <nav aria-label="화면"><a href="#" aria-current={view !== "games" ? "page" : undefined}>타자</a><a href="#games" aria-current={view === "games" ? "page" : undefined}>경기</a></nav>
        <span className="asof">{index.season} 정규시즌, {day(index.through)} 경기까지</span>
      </div></header>
      <main className="wrap" onClickCapture={(e) => { if ((e.target as Element).closest("a.row")) scroll.current[view] = scrollY; }}>
        {player ? <Detail key={player.id} p={player} since={index.since} back={from} /> : view === "games" ? <Games team={team} date={date} id={game} pick={bat} /> : (
          <>
            <div className="teams" role="group" aria-label="팀 선택">
              {["전체", ...TEAMS].map((t) => (
                <button key={t} aria-pressed={!query && team === t} onClick={() => pick(t)}>{t !== "전체" && <Logo team={t} />}<span>{t}</span></button>
              ))}
            </div>
            <div className="tools">
              <div className="seg" role="group" aria-label="정렬">
                {SORTS.map(([k, label]) => <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)}>{label}</button>)}
              </div>
              <select aria-label="포지션" value={pos} onChange={(e) => setPos(e.target.value)}>{POS.map((x) => <option key={x} value={x}>{x === "전체" ? "모든 포지션" : x}</option>)}</select>
              <input type="search" placeholder="선수 이름" aria-label="선수 이름 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>

            <div className="head" aria-hidden="true"><span>타자</span><span>최근 20타석 (오른쪽이 최신)</span><span>타율</span><span>OPS</span><span>시즌 OPS</span><span>폼</span></div>
            {groups.main.length ? <ul className="list">{groups.main.map(row)}</ul>
              : !(groups.few.length + groups.idle.length) && <p className="empty">조건에 맞는 타자가 없어요. 이름이나 포지션을 바꿔보세요.</p>}
            {[["아직 20타석이 안 된 타자", groups.few], [`최근 ${IDLE_DAYS}일 동안 타석이 없는 타자`, groups.idle]].map(([title, l]) => (l as Summary[]).length > 0 && (
              <details key={title as string} open={!!query}><summary>{title as string} {(l as Summary[]).length}명</summary><ul className="list">{(l as Summary[]).map(row)}</ul></details>
            ))}

            <section className="guide">
              <h2>보는 법</h2>
              <ul className="legend">
                <li><Strip kinds={["HR"]} /> 홈런</li><li><Strip kinds={["2B", "3B"]} /> 2·3루타</li><li><Strip kinds={["1B"]} /> 단타</li>
                <li><Strip kinds={["BB", "HBP"]} /> 볼넷, 사구</li><li><Strip kinds={["K"]} /> 삼진</li><li><Strip kinds={["OUT"]} /> 범타</li>
              </ul>
              <p><b>폼은 자기 자신과 비교한 값이에요.</b> 그 타자의 모든 20타석 구간 OPS를 줄 세워서 지금이 어디쯤인지 봅니다. 상위 10%면 아주 좋음, 30%까지 좋음, 하위 30%부터 주춤, 하위 10%면 많이 주춤이에요. 100타석을 넘긴 타자만 판단해요.</p>
              <p><b>타순은 팀의 가장 최근 선발 라인업이에요.</b> 라인업에 없던 타자는 그 아래에 최근 20타석 OPS순으로 나와요.</p>
              <p><b>다음 경기 예측으로 쓰지는 마세요.</b> 2026시즌으로 확인해보니, 평소보다 가장 잘 치던 타자들과 가장 못 치던 타자들의 다음 20타석 성적이 거의 같았어요. 20타석은 운에 따라 크게 흔들립니다.</p>
            </section>
          </>
        )}
      </main>
      <footer className="wrap foot"><span>데이터: KBO, {day(index.through)} 경기까지</span><a href="https://smmartworld.github.io/kbostarter/">선발투수 예측은 선발누구에서</a></footer>
    </>
  );
}

function Row({ p, rank }: { p: Summary; rank?: number }) {
  return (
    <li><a className="row" href={`#${p.id}`}>
      <span className="who">{rank !== undefined && <i className="ord">{rank || ""}</i>}<Logo team={p.team} /><b>{p.name}</b><small>{p.no !== null && <span className="no">No.{p.no}</span>}{p.pos}</small></span>
      <Strip kinds={p.strip} />
      <span className="num avg"><small>타율</small>{rate(p.recent.avg)}</span>
      <span className="num ops"><small>OPS</small>{rate(p.recent.ops)}</span>
      <span className="num sea"><small>시즌</small>{rate(p.season.ops)}</span>
      <FormTag form={p.form} />
    </a></li>
  );
}
