"use client";

import { useEffect, useState } from "react";
import type { Hand, Line, Match, Schedule, Side } from "@/lib/types";
import { day, Flow, FormTag, Logo, rate, Strip } from "./ui";

const WEEK = "일월화수목금토";
export const HAND: Record<Hand, string> = { L: "좌투", R: "우투", U: "언더" };
const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);

let cache: Schedule | null = null; // 선수 화면에서 돌아올 때 바로 그려서 보던 자리를 지킨다

export default function Games({ team, date, id, pick }: { team: string; date?: string; id?: string; pick?: string }) {
  const [data, setData] = useState(cache);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (cache) return;
    let live = true;
    fetch("/data/games.json").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d) => { cache = d; if (live) setData(d); }, () => live && setFailed(true));
    return () => { live = false; };
  }, []);
  if (failed) return <p className="empty">경기를 불러오지 못했어요. 새로고침해보세요.</p>;
  if (!data) return <p className="empty">불러오는 중</p>;
  const now = today(), days = data.days;
  if (!days.length) return <p className="empty">아직 경기 기록이 없어요.</p>;
  // 오늘이나 다가오는 경기가 있으면 그날, 없으면 마지막 경기일
  const d = days.find((x) => x.date === date) ?? days.find((x) => x.date >= now) ?? days[days.length - 1];
  const g = d.games.find((x) => x.id === id) ?? d.games.find((x) => x.sides.some((s) => s.team === team)) ?? d.games[0];
  const label = (x: string) => (x === now ? "오늘" : `${day(x)} (${WEEK[new Date(x).getUTCDay()]})`);
  return (
    <>
      {days[days.length - 1].date < now && <p className="note">예정된 경기가 없어서 마지막 경기들을 보여줘요. 시즌이 시작되면 오늘 경기와 예고 선발이 나와요.</p>}
      <div className="seg dates" role="group" aria-label="날짜">{days.map((x) => <a key={x.date} href={`#games/${x.date}`} aria-current={x === d ? "true" : undefined}>{label(x.date)}</a>)}</div>
      <div className="matches" role="group" aria-label="경기">
        {d.games.map((x) => (
          <a key={x.id} href={`#games/${d.date}/${x.id}`} aria-current={x === g ? "true" : undefined}>
            <span><Logo team={x.sides[0].team} />{x.sides[0].team}</span><span><Logo team={x.sides[1].team} />{x.sides[1].team}</span>
            <small>{x.state === "예정" ? x.time : x.state}</small>
          </a>
        ))}
      </div>
      <Game key={g.id} g={g} date={d.date} team={team} since={data.since} pick={g.id === id ? pick : undefined} />
    </>
  );
}

function Game({ g, date, team, since, pick }: { g: Match; date: string; team: string; since: string; pick?: string }) {
  const at = pick ? +(pick === "home") : g.sides[1].team === team ? 1 : 0;
  if (g.state === "취소") return <p className="empty">취소된 경기예요.</p>;
  const s = g.sides[at], p = s.against;
  return (
    <section>
      <div className="duel" role="group" aria-label="타선 선택">
        {g.sides.map((x, i) => (
          <div key={x.team} className={at === i ? "on" : undefined}><a href={`#games/${date}/${g.id}/${i ? "home" : "away"}`} aria-current={at === i ? "true" : undefined}>
            <span className="t"><Logo team={x.team} />{x.team} 타선</span>
            <b>{rate(x.recent.ops)}</b>
            <small>최근 20타석 합산 OPS</small>
          </a>
            <span className="vs">{x.against ? <>상대 선발 {x.against.id ? <a href={`#p${x.against.id}`}>{x.against.name}</a> : x.against.name}{x.against.hand && !/\([좌우]\)/.test(x.against.name) && ` (${HAND[x.against.hand]})`}</> : "상대 선발 미정"}</span>
          </div>
        ))}
      </div>
      {s.batters.length ? <Lineup s={s} /> : <p className="empty">아직 라인업이 없어요.</p>}
      <p className="fine">
        {s.confirmed ? "선발 라인업이에요." : "라인업 발표 전이라 직전 경기 라인업으로 보여줘요."} 모든 값은 {day(date)} 경기 전까지의 기록이고, 좌우 성적과 맞대결은 {since.slice(0, 4)}년 {day(since)}부터 쌓인 타석이에요. 맞대결은 대부분 몇 타석뿐이라 참고만 하세요.
      </p>
      <p className="fine"><b>안타 확률</b>은 상대 선발과의 한 타석에서 안타를 칠 확률, 그 옆은 이 경기에서 안타를 하나라도 칠 확률이에요. 시즌 안타 비율과 상대 선발의 피안타 비율로 계산해요. 최근 흐름은 넣어도 더 맞지 않아서 뺐어요.</p>
      {p && <a className="link" href={`https://smmartworld.github.io/kbostarter/#game/${date}`}>선발누구에서 {day(date)} 선발 보기</a>}
    </section>
  );
}

const meet = (l: Line) => (l.pa ? `${l.ab}타수 ${l.h}안타${l.hr ? ` ${l.hr}홈런` : ""}` : "기록 없음");

function Lineup({ s }: { s: Side }) {
  const p = s.against, hand = p?.hand ? (p.hand === "L" ? "좌투" : "우투") : null;
  return (
    <>
      <div className="head game" aria-hidden="true"><span>타순</span><span>최근 20타석 (오른쪽이 최신)</span><span>안타 확률</span><span>{hand ? `${hand} 상대 OPS` : ""}</span><span>{p ? `${p.name} 상대` : ""}</span></div>
      <ol className="list">
        {s.batters.map((b, i) => {
          const body = (
            <>
              <span className="who"><i className="ord">{i + 1}</i><b>{b.name}</b><FormTag form={b.form} /></span>
              <Strip kinds={b.strip} />
              <Flow streaks={b.streaks} lately={b.lately} lead={`최근 OPS ${rate(b.ops)}`} />
              <span className="num ops">{b.hit ? <><small>안타 확률</small>{Math.round(b.hit.pa * 100)}%<em>경기 {Math.round(b.hit.game * 100)}%</em></> : "-"}</span>
              <span className="num hand">{hand && b.hand && <><small>{hand}</small>{rate(b.hand.ops)}<em>{b.hand.pa}타석</em></>}</span>
              <span className="num meet">{b.sp && <><small>{p!.name} 상대 </small>{meet(b.sp)}</>}</span>
            </>
          );
          return <li key={i}>{b.id ? <a className="row game" href={`#${b.id}`}>{body}</a> : <div className="row game">{body}</div>}</li>;
        })}
      </ol>
    </>
  );
}
