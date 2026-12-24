"use client";

import { useState } from "react";
import type { Book } from "@/lib/book";
import { dayNum, isoDay, slash } from "@/lib/book";
import type { Change, SGame } from "@/lib/starter-types";
import type { StarterState } from "./useStarter";

const describe = (c: Change) => (c.type === "우천취소" ? `${slash(c.date!)} ${c.team} 경기 취소` : c.type === "선발 지정" ? `${slash(c.date!)} ${c.team} ${c.player} 선발` : c.type === "휴식/말소" ? `${c.player} ${slash(c.date!)}까지 휴식` : `${c.player} 제외`);

/** 가정이 걸려 있는 동안 화면 위에 떠 있는 줄 */
export function AssumeBar({ state }: { state: StarterState }) {
  const { assume, setAssume } = state;
  if (!assume.length) return null;
  return (
    <div className="assume"><div className="wrap">
      <span>{assume.map((c, i) => <button key={i} className="chip" aria-label={`${describe(c)} 가정 지우기`} onClick={() => setAssume(assume.filter((_, k) => k !== i))}>{describe(c)}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg></button>)}</span>
      <button className="text" onClick={() => setAssume([])}>모두 지우기</button>
    </div></div>
  );
}

/** 우천취소나 선발 변경을 가정해서 뒤 경기 예측이 어떻게 바뀌는지 본다. 이 기기에서만 적용된다 */
export default function Assume({ g, state, book }: { g: SGame; state: StarterState; book: Book }) {
  const { assume, setAssume } = state;
  const [team, setTeam] = useState(g.away);
  const [name, setName] = useState("");
  if (g.assumed) return <section className="part"><h2>가정해보기</h2><button className="btn" onClick={() => setAssume(assume.filter((c) => !(c.type === "우천취소" && c.date === g.date && (c.team === g.away || c.team === g.home))))}>취소 가정 되돌리기</button></section>;
  if (g.pre || g.status !== "예정" || g.date < book.today || book.played(g.away, g.date).length < 5) return null;
  const pool = [...new Set(book.played(team, g.date).slice(-24).map((x) => x.sp!).reverse())], who = name.trim();
  const put = (c: Omit<Change, "team" | "local">) => setAssume([...assume.filter((x) => !(x.team === team && x.type === c.type && (c.type === "선발 지정" ? x.date === c.date : x.player === c.player))), { ...c, team, local: true }]);
  return (
    <details className="more"><summary>가정해보기</summary>
      <p className="dim">경기가 취소되거나 선발이 바뀌면 뒤 경기 예측이 어떻게 달라지는지 볼 수 있어요. 이 기기에서만 적용돼요.</p>
      <button className="btn" onClick={() => setAssume([...assume, { type: "우천취소", team: g.home, date: g.date, local: true }])}>이 경기 우천취소로 가정</button>
      <div className="assume-form">
        <div className="seg" role="group" aria-label="팀">{[g.away, g.home].map((t) => <button key={t} aria-pressed={team === t} onClick={() => { setTeam(t); setName(""); }}>{t}</button>)}</div>
        <input list={`pool-${g.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="투수 이름" aria-label="투수 이름" autoComplete="off" />
        <datalist id={`pool-${g.id}`}>{pool.map((x) => <option key={x} value={x} />)}</datalist>
      </div>
      <div className="names">{pool.slice(0, 7).map((x) => <button key={x} aria-pressed={who === x} onClick={() => setName(x)}>{x}</button>)}</div>
      <div className="acts">
        <button className="btn" disabled={!who} onClick={() => put({ type: "선발 지정", player: who, date: g.date })}>이 경기 선발로</button>
        <button className="btn" disabled={!who} onClick={() => put({ type: "휴식/말소", player: who, date: isoDay(dayNum(book.today) + 10) })}>10일 휴식</button>
        <button className="btn" disabled={!who} onClick={() => put({ type: "로테이션 제외", player: who })}>로테이션에서 제외</button>
      </div>
    </details>
  );
}
