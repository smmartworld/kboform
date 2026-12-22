"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Index, Summary } from "@/lib/types";
import { TEAMS } from "@/lib/types";
import Detail from "./Detail";
import { day, FormTag, Logo, rate, Strip } from "./ui";

type Sort = "recent" | "form" | "season" | "name";
const SORTS: [Sort, string][] = [["recent", "최근 20타석"], ["form", "폼"], ["season", "시즌"], ["name", "이름"]];
const POS = ["전체", "포수", "내야수", "외야수"];
const IDLE_DAYS = 14;

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저 */ } },
};
const key: Record<Exclude<Sort, "name">, (p: Summary) => number> = {
  recent: (p) => p.recent.ops ?? -1, form: (p) => p.form?.pct ?? -1, season: (p) => p.season.ops ?? -1,
};
const order = (list: Summary[], sort: Sort) =>
  [...list].sort((a, b) => (sort === "name" ? 0 : key[sort](b) - key[sort](a)) || a.name.localeCompare(b.name, "ko"));

export default function App({ index }: { index: Index }) {
  const [team, setTeam] = useState("삼성");
  const [sort, setSort] = useState<Sort>("recent");
  const [pos, setPos] = useState("전체");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const scroll = useRef(0);

  useEffect(() => {
    const read = () => {
      const id = location.hash.slice(1);
      setOpen(index.players.some((p) => p.id === id) ? id : null);
    };
    const saved = store.get("team");
    if (saved && (saved === "전체" || TEAMS.includes(saved as never))) setTeam(saved); // eslint-disable-line react-hooks/set-state-in-effect
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, [index]);
  useEffect(() => { scrollTo(0, open ? 0 : scroll.current); }, [open]);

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

  const player = open ? index.players.find((p) => p.id === open) : null;
  const pick = (t: string) => { setTeam(t); setQuery(""); store.set("team", t); };
  const row = (p: Summary) => <Row key={p.id} p={p} onOpen={() => { scroll.current = scrollY; }} />;

  return (
    <>
      <header className="top"><div className="wrap">
        <a className="brand" href="#">20타석 분석기</a>
        <span className="asof">{index.season} 정규시즌, {day(index.through)} 경기까지</span>
      </div></header>
      <main className="wrap">
        {player ? <Detail key={player.id} p={player} since={index.since} /> : (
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
              <p><b>다음 경기 예측으로 쓰지는 마세요.</b> 2026시즌으로 확인해보니, 평소보다 가장 잘 치던 타자들과 가장 못 치던 타자들의 다음 20타석 성적이 거의 같았어요. 20타석은 운에 따라 크게 흔들립니다.</p>
            </section>
          </>
        )}
      </main>
      <footer className="wrap foot"><span>데이터: KBO</span><a href="https://smmartworld.github.io/kbostarter/">선발투수 예측은 선발누구에서</a></footer>
    </>
  );
}

function Row({ p, onOpen }: { p: Summary; onOpen: () => void }) {
  return (
    <li><a className="row" href={`#${p.id}`} onClick={onOpen}>
      <span className="who"><Logo team={p.team} /><b>{p.name}</b><small>{p.no !== null && <span className="no">No.{p.no}</span>}{p.pos}</small></span>
      <Strip kinds={p.strip} />
      <span className="num avg"><small>타율</small>{rate(p.recent.avg)}</span>
      <span className="num ops"><small>OPS</small>{rate(p.recent.ops)}</span>
      <span className="num sea"><small>시즌</small>{rate(p.season.ops)}</span>
      <FormTag form={p.form} />
    </a></li>
  );
}
