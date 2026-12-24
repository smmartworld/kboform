"use client";

import { useState } from "react";
import { dayNum, isoDay, slash, type Book } from "@/lib/book";
import { TEAMS } from "@/lib/types";
import { Logo, store } from "./ui";

const WEEK = "일월화수목금토";
const weekday = (iso: string) => new Date(iso).getUTCDay();
const Arrow = ({ d, label, onClick, off }: { d: string; label: string; onClick: () => void; off?: boolean }) => (
  <button className="arrow" aria-label={label} onClick={onClick} disabled={off}><svg viewBox="0 0 12 12" aria-hidden="true"><path d={d} /></svg></button>
);

interface Props { book: Book; team: string; pickTeam: (t: string) => void; date: string; go: (date: string) => void; seasons: number[]; season: (y: number) => void; trial: boolean }

export default function Month({ book, team, pickTeam, date, go, seasons, season, trial }: Props) {
  // 좁은 화면은 한 주만, 넓은 화면은 한 달을 먼저 보여준다. 직접 바꾸면 그대로 기억한다
  const [fold, setFold] = useState(() => { const s = store.get("fold"); return s ? s === "1" : innerWidth < 900; });
  const [shown, setShown] = useState({ date, month: date.slice(0, 7) });
  if (shown.date !== date) setShown({ date, month: date.slice(0, 7) });
  const { month } = shown, games = book.calendar(team);
  const all = [...book.file.pre, ...book.games], first = all.reduce((a, g) => (g.date < a ? g.date : a), "9999"), end = all.reduce((a, g) => (g.date > a ? g.date : a), "");
  const turn = (n: number) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const can = (m: string) => m >= first.slice(0, 7) && m <= end.slice(0, 7);
  const sunday = dayNum(date) - weekday(date), [y, m] = month.split("-").map(Number);
  const cells: (string | null)[] = fold ? Array.from({ length: 7 }, (_, i) => isoDay(sunday + i))
    : [...Array(weekday(`${month}-01`)).fill(null), ...Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => isoDay(dayNum(`${month}-01`) + i))];
  const head = fold ? date.slice(0, 7) : month;

  const cell = (d: string) => {
    const g = games.get(d);
    if (!g) return <button key={d} className={`day off${d === date ? " on" : ""}${d === book.today ? " today" : ""}`} onClick={() => go(d)} aria-label={`${slash(d)} 경기 없음`}><span className="n">{+d.slice(8)}</span></button>;
    const home = g.home === team, opp = home ? g.away : g.home, s = book.starter(g, home ? "h" : "a");
    const [me, op] = home ? [g.hs, g.as] : [g.as, g.hs];
    const res = g.status === "취소" || g.status === "노게임" ? g.status : g.status === "종료" && me !== null && op !== null ? (me > op ? "승" : me < op ? "패" : "무") : "";
    const guess = s.kind === "pred", who = g.status === "취소" ? "" : s.name ?? "";
    return (
      <button key={d} className={`day${d === date ? " on" : ""}${d === book.today ? " today" : ""}`} onClick={() => go(d)} aria-current={d === date ? "date" : undefined}
        aria-label={`${slash(d)} ${WEEK[weekday(d)]}요일, ${g.pre ? "시범경기 " : ""}${opp} ${home ? "홈" : "원정"} ${res}${who ? `, 선발 ${guess ? "예측 " : ""}${who}` : ""}`}>
        <span className="n">{+d.slice(8)}{res && res.length === 1 && <i className={res === "승" ? "win" : res === "패" ? "lose" : ""}>{res}</i>}</span>
        <span className="o">{home ? "" : "@"}{opp}</span>
        <span className={`s${guess ? " guess" : ""}`}>{res.length > 1 ? res : who || (g.pre ? "시범" : "\u00a0")}</span>
      </button>
    );
  };
  return (
    <section className="month" aria-label={`${team} 경기 달력`}>
      <div className="month-head">
        <h2>{+head.slice(0, 4)}년 {+head.slice(5)}월</h2>
        <label className="my"><Logo team={team} /><select aria-label="응원팀" value={team} onChange={(e) => pickTeam(e.target.value)}>{TEAMS.map((t) => <option key={t}>{t}</option>)}</select></label>
        <span className="steps">
          {date !== book.today && book.today >= first && book.today <= end && <button className="text" onClick={() => go(book.today)}>오늘</button>}
          {fold ? <><Arrow label="지난주" d="M7.5 2 3.5 6l4 4" onClick={() => go(isoDay(dayNum(date) - 7))} off={date <= first} /><Arrow label="다음 주" d="M4.5 2l4 4-4 4" onClick={() => go(isoDay(dayNum(date) + 7))} off={date >= end} /></>
            : <><Arrow label="이전 달" d="M7.5 2 3.5 6l4 4" onClick={() => setShown({ date, month: turn(-1) })} off={!can(turn(-1))} /><Arrow label="다음 달" d="M4.5 2l4 4-4 4" onClick={() => setShown({ date, month: turn(1) })} off={!can(turn(1))} /></>}
        </span>
      </div>
      <div className="cal">{[...WEEK].map((w) => <span key={w} className="dow">{w}</span>)}{cells.map((d, i) => (d ? cell(d) : <span key={i} />))}</div>
      <div className="month-foot">
        <span>{!trial && seasons.length > 1 && seasons.map((s) => <button key={s} className="text plain" aria-pressed={s === book.file.season} onClick={() => season(s)}>{s} 시즌</button>)}</span>
        <button className="text" onClick={() => { setFold(!fold); store.set("fold", fold ? "0" : "1"); }}>{fold ? "한 달 보기" : "한 주만 보기"}</button>
      </div>
    </section>
  );
}
