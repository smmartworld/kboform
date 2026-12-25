"use client";

import { useEffect, useState } from "react";
import type { ArmForm, DayLineups, Hand, Index, Line, Match, Now, Pen, Side } from "@/lib/types";
import type { Book, Starter } from "@/lib/book";
import { outsOf, slash } from "@/lib/book";
import { era, innings, gap, restOf } from "@/lib/pitch";
import { TEAMS } from "@/lib/types";
import type { SGame } from "@/lib/starter-types";
import Assume from "./Assume";
import Month from "./Month";
import { Flags } from "./RotationGrid";
import { Candidates, More, Versus } from "./Starters";
import { load, type StarterState } from "./useStarter";
import { day, Flow, FormTag, Logo, rate, Starts, Strip } from "./ui";

const WEEK = "일월화수목금토";
export const HAND: Record<Hand, string> = { L: "좌투", R: "우투", U: "언더" };

interface Props { index: Index; state: StarterState; team: string; pickTeam: (t: string) => void; date?: string; id?: string; tab?: string; pick?: string; startTrial: () => void; endTrial: () => void }

/** 날짜를 고르지 않았을 때 보여줄 날. 시즌 중이면 오늘, 아니면 가장 가까운 개막일이나 마지막 날 */
function defaultDate(book: Book) {
  const all = [...book.file.pre, ...book.games].map((g) => g.date).sort(), t = book.today;
  return !all.length || (t >= all[0] && t <= all[all.length - 1]) ? t : t < all[0] ? all[0] : all[all.length - 1];
}

export default function Games({ index, state, team, pickTeam, date: asked, id, tab, pick, startTrial, endTrial }: Props) {
  const { book, info, trial } = state;
  if (!book) return <p className="empty">{state.failed ? "경기를 불러오지 못했어요. 새로고침해보세요." : "불러오는 중"}</p>;
  const date = asked && /^\d{4}-\d\d-\d\d$/.test(asked) ? asked : defaultDate(book);
  const bats = tab === "bats" || tab === "home" || tab === "away"; // 예전 주소의 home·away도 타선으로 연다
  const side = tab === "home" || tab === "away" ? tab : pick;
  const to = (d: string, g?: string) => { location.hash = `games/${d}${g || bats ? `/${g ?? ""}` : ""}${bats ? "/bats" : ""}`; };
  // 응원팀 경기를 맨 앞에, 나머지는 정해 둔 팀 순서대로
  const place = (g: SGame) => Math.min(...[g.away, g.home].map((t) => (t === team ? -1 : TEAMS.indexOf(t as never))));
  const list = book.on(date).sort((a, b) => place(a) - place(b) || a.no - b.no), g = list.find((x) => x.id === id) ?? list[0];
  const opening = book.games[0]?.date, wait = opening && book.today < opening && !trial ? Math.round((Date.parse(opening) - Date.parse(book.today)) / 864e5) : 0;
  const nextDay = [...book.file.pre, ...book.games].map((x) => x.date).filter((d) => d > date).sort()[0];
  return (
    <>
      {trial && <p className="banner"><span>2026년 {day(book.today)} 시점 체험 화면</span><button className="text" onClick={endTrial}>나가기</button></p>}
      {wait > 0 && <p className="banner"><span><b>{book.file.season} 개막까지 {wait}일</b></span><button className="text" onClick={startTrial}>지난 시즌으로 체험하기</button></p>}
      <div className="board">
        <div className="board-cal">
          <Month book={book} team={team} pickTeam={pickTeam} date={date} go={to} seasons={info!.seasons} trial={trial}
            season={(y) => load<{ games: SGame[]; pre: SGame[] }>(`starter/season-${y}.json`).then((f) => { const all = [...f.pre, ...f.games]; to(book.today.startsWith(`${y}`) && all.some((x) => x.date >= book.today) ? book.today : y < +book.today.slice(0, 4) || all[all.length - 1].date < book.today ? all[all.length - 1].date : all[0].date); }, () => {})} />
        </div>
        {list.length > 1 && <Others list={list} book={book} date={date} on={g} to={to} />}
        <div className="board-main">
          {g ? <Game key={`${g.id}|${trial}`} g={g} index={index} state={state} book={book} team={team} date={date} bats={bats} side={side} />
            : <div className="empty"><p>{slash(date)}은 경기가 없어요.</p>{nextDay && <button className="btn" onClick={() => to(nextDay)}>다음 경기일로 ({slash(nextDay)})</button>}</div>}
        </div>
      </div>
    </>
  );
}

function Others({ list, book, date, on, to }: { list: SGame[]; book: Book; date: string; on: SGame; to: (d: string, g?: string) => void }) {
  const name = (s: Starter) => <span className={`sp ${s.kind}`}>{s.name ?? "미정"}{s.kind === "pred" && <i>{Math.round(s.p! * 100)}%</i>}</span>;
  return (
    <section className="board-others" aria-label="이날 전체 경기">
      <h2>{date === book.today ? "오늘" : slash(date)} 경기 선발</h2>
      {list.map((g) => (
        <button key={g.id} className={`other${g === on ? " on" : ""}`} aria-current={g === on ? "true" : undefined} onClick={() => to(date, g.id)}>
          <span className="t"><Logo team={g.away} /><span>{g.away}</span></span>{name(book.starter(g, "a"))}
          <span className="mid">{g.status === "종료" ? `${g.as}:${g.hs}` : g.status === "예정" ? g.time || "예정" : g.status}{g.no > 0 && <small>DH {g.no}</small>}</span>
          {name(book.starter(g, "h"))}<span className="t"><span>{g.home}</span><Logo team={g.home} /></span>
        </button>
      ))}
    </section>
  );
}

function Game({ g, index, state, book, team, date, bats, side }: { g: SGame; index: Index; state: StarterState; book: Book; team: string; date: string; bats: boolean; side?: string }) {
  const [match, setMatch] = useState<Match | null | undefined>(undefined); // undefined: 아직 모름, null: 라인업 없음
  const [now, setNow] = useState<Now | null>(null);
  // 체험 화면에서는 그 시점보다 뒤의 기록을 보여주지 않는다
  const known = index.lineups.includes(date) && !(state.trial && date > book.today);
  useEffect(() => {
    let live = true;
    if (known) load<DayLineups>(`lineups/${date}.json`).then((l) => live && setMatch(l.find((x) => x.id === g.id) ?? null), () => live && setMatch(null));
    load<Now>(state.trial ? "now-replay.json" : "now.json").then((n) => live && setNow(n), () => {});
    return () => { live = false; };
  }, [known, date, g.id, state.trial]);
  const found = known ? match : null;
  const a = book.starter(g, "a"), h = book.starter(g, "h");
  const arm = (s: Starter, i: 0 | 1): (ArmForm & { hand: Hand | null }) | null => {
    if (!s.pid) return null;
    const x = found?.sides[i].against; // 원정 타선의 상대가 홈 선발
    if (x?.id === s.pid && x.outings) return { hand: x.hand, form: x.form ?? null, streaks: x.streaks ?? [], outings: x.outings };
    return date >= book.today && !g.pre ? now?.arms[s.pid] ?? null : null;
  };
  const make = (t: string): Side | null => { const x = date >= book.today && !g.pre ? now?.teams[t] : null; return x ? { team: t, confirmed: false, batters: x.batters, recent: x.recent, hand: x.recent, against: null, pen: x.pen } : null; };
  const sides: [Side | null, Side | null] = found?.sides ?? [make(g.away), make(g.home)];
  const arms = [arm(a, 1), arm(h, 0)] as const, base = `#games/${date}/${g.id}`;
  const when = date === book.today ? "오늘" : `${day(date)} (${WEEK[new Date(date).getUTCDay()]})`;
  const past = date < book.today; // 앞날의 경기는 오늘 기준 로테이션 위에서 본다
  // 불펜은 그 경기 바로 앞까지의 등판을 알 때만 보여준다. 사이에 남은 경기가 있으면 누가 던질지 모른다
  const fresh = (t: string) => past || !book.list(t).some((x) => (x.status === "예정" || x.status === "진행") && x.date >= book.today && x.date < date);
  const pens = !g.pre && g.status !== "취소" && fresh(g.away) && fresh(g.home) && (past || Math.abs(gap(date, now?.date ?? "2000-01-01")) <= 4);
  const over = g.status === "종료" || g.status === "노게임";
  return (
    <article className="match">
      <div className="match-head">
        <h1>{g.away} {over ? <b>{g.as ?? "-"}:{g.hs ?? "-"}</b> : "대"} {g.home}</h1>
        <span>{g.pre && "시범경기 "}{when} {over ? g.status : g.status === "취소" ? (g.assumed ? "취소로 가정" : "취소") : g.status === "진행" ? "경기 중" : g.time} {g.venue}{g.no > 0 && ` DH ${g.no}차전`}</span>
      </div>
      <nav className="tabs" aria-label="경기 정보"><a href={base} aria-current={bats ? undefined : "page"}>프리뷰</a><a href={`${base}/bats`} aria-current={bats ? "page" : undefined}>타선 자세히</a></nav>
      {bats ? <Bats g={g} loading={match === undefined && known} sides={sides} index={index} sps={[a, h]} arms={arms} team={team} base={base} side={side} />
        : (
          <>
            <div className="arms"><Arm s={a} arm={arms[0]} book={book} g={g} /><span className="vs-mark" aria-hidden="true">vs</span><Arm s={h} arm={arms[1]} book={book} g={g} /></div>
            {!g.pre && <Versus g={g} a={a} h={h} book={book} />}
            {arms.some((x) => x?.outings.length) && (
              <section className="part"><h2>최근 선발 등판</h2>
                {[a, h].map((x, k) => { const l = arms[k]?.outings ?? []; return l.length > 0 && <div key={x.team} className="run"><h3><Logo team={x.team} />{x.name}{arms[k]!.streaks.slice(0, 1).map((t) => <b key={t.text} className={t.good ? "good" : "bad"}>{t.text}</b>)}</h3><Starts list={l} big /></div>; })}
              </section>
            )}
            <Candidates g={g} a={a} h={h} book={book} />
            <Glance g={g} sides={sides} loading={match === undefined && known} index={index} base={base} />
            {pens && <Bullpen g={g} pens={[sides[0]?.pen, sides[1]?.pen]} />}
            {!g.pre && !past && book.played(g.away, date).length > 0 && (
              <a className="rota-link" href="#rotation"><span><b>{g.away}</b><Flags flags={book.rotation(g.away, book.today).flags.slice(0, 2)} /></span><span><b>{g.home}</b><Flags flags={book.rotation(g.home, book.today).flags.slice(0, 2)} /></span><em>로테이션 보기</em></a>
            )}
            {g.pre && <p className="note">시범경기는 기록과 예측에 넣지 않아요. 예고 선발과 라인업, 타석 결과만 보여줘요.</p>}
            {!g.pre && <More g={g} a={a} h={h} book={book} />}
            <Assume g={g} state={state} book={book} />
          </>
        )}
    </article>
  );
}

/** 두 팀 타선을 타순끼리 나란히 놓고 색으로 훑어본다. 자세한 타석은 '타선 자세히'에 있다 */
function Glance({ g, sides, loading, index, base }: { g: SGame; sides: [Side | null, Side | null]; loading: boolean; index: Index; base: string }) {
  if (g.status === "취소") return null;
  if (loading) return <p className="empty">불러오는 중</p>;
  const [x, y] = sides;
  if (!x?.batters.length && !y?.batters.length) return <section className="part"><h2>타선 비교</h2><p className="dim">아직 라인업이 없어요.</p></section>;
  const one = (s: Side | null, i: number) => {
    const b = s?.batters[i];
    if (!b) return <span />;
    const st = b.streaks[0], ops = b.ops, body = (
      <>
        <span className="g-name"><i>{i + 1}</i><b>{b.name}</b><em className={ops === null ? "" : ops >= 1 ? "hot" : ops < 0.45 ? "cold" : ""}>{rate(ops)}</em></span>
        {b.strip.length ? <Strip kinds={b.strip} mini /> : <span className="dim">타석 없음</span>}
        <small className={st ? (st.good ? "good" : "bad") : b.form && b.form.tone < 0 ? "bad" : b.form && b.form.tone > 0 ? "good" : ""}>{st?.text ?? (b.form && b.form.tone !== 0 ? b.form.label : "\u00a0")}</small>
      </>
    );
    return b.id ? <a className="g-bat" href={`#${b.id}`}>{body}</a> : <div className="g-bat">{body}</div>;
  };
  const old = g.date.slice(0, 4) > `${index.season}` && !g.pre;
  return (
    <section className="part glance"><h2>타선 비교</h2>
      <div className="g-row g-top">{sides.map((s, i) => <span key={i}><Logo team={i ? g.home : g.away} /><b>{i ? g.home : g.away}</b><em>{s && s.recent.pa > 0 ? rate(s.recent.ops) : "-"}</em></span>)}</div>
      <ol>{Array.from({ length: 9 }, (_, i) => <li key={i} className="g-row">{one(x, i)}{one(y, i)}</li>)}</ol>
      <ul className="legend mini-legend"><li><i className="sw hr" />홈런</li><li><i className="sw xb" />2·3루타</li><li><i className="sw hit1" />단타</li><li><i className="sw walk" />볼넷</li><li><i className="sw k" />삼진</li><li><i className="sw" />아웃</li></ul>
      <p className="fine">숫자는 {g.pre ? "시범경기 " : ""}최근 20타석 OPS, 오른쪽 칸이 최신이에요. {x?.confirmed && y?.confirmed ? "" : "라인업 발표 전인 팀은 직전 경기 라인업이에요. "}{old && `새 시즌 기록이 쌓이기 전이라 ${index.season}년 마지막 타석을 보여줘요.`}</p>
      <a className="link" href={`${base}/bats`}>타석 결과와 상대 전적 자세히 보기</a>
    </section>
  );
}

/** 두 팀의 주요 불펜과 최근 사흘 투구 수. 칸이 진할수록 많이 던졌다 */
function Bullpen({ g, pens }: { g: SGame; pens: [Pen | undefined, Pen | undefined] }) {
  if (!pens.some((p) => p?.arms.length)) return null;
  const days = [3, 2, 1].map((n) => new Date(Date.parse(g.date) - n * 864e5).toISOString().slice(0, 10));
  return (
    <section className="part bullpen"><h2>불펜 상태</h2>
      <div className="g-row">{pens.map((p, i) => {
        const team = i ? g.home : g.away;
        return (
          <div key={team}>
            <div className="pen-top"><Logo team={team} /><b>{team}</b><em><small>ERA</small> {era(p?.era ?? null)}</em></div>
            <div className="pen-days" aria-hidden="true">{days.map((d) => <span key={d}>{WEEK[new Date(d).getUTCDay()]}</span>)}</div>
            <ul>{p?.arms.map((x) => {
              const list = x.last.map(([date, np]) => ({ date, np })), rest = restOf(list, g.date), thrown = days.map((d) => list.filter((y) => y.date === d).reduce((a, y) => a + y.np, 0));
              return (
                <li key={x.id} className={x.id === p.closer ? "closer" : undefined}><a href={`#p${x.id}`}>
                  <span><b>{x.name}</b><small className={rest.tired ? "tired" : ""}>{rest.tired ? rest.text : x.s > x.h ? `${x.s}세이브` : x.h ? `${x.h}홀드` : `ERA ${era(x.era)}`}</small></span>
                  <span className="pen-cells" role="img" aria-label={`최근 사흘 투구 수 ${thrown.join(", ")}`}>{thrown.map((n, k) => <i key={k} className={n >= 25 ? "p3" : n >= 15 ? "p2" : n ? "p1" : ""}>{n || ""}</i>)}</span>
                </a></li>
              );
            })}</ul>
          </div>
        );
      })}</div>
      <p className="fine">필승조부터 보여주고, 선 아래가 마무리예요. 숫자는 {days.map((d) => WEEK[new Date(d).getUTCDay()]).join("·")}요일에 던진 공 개수예요.</p>
    </section>
  );
}

function Arm({ s, arm, book, g }: { s: Starter; arm: ArmNow; book: Book; g: SGame }) {
  const st = s.name && !g.pre ? book.stats(s.team, s.name, g.date) : null, mine = s.team === g.away ? g.a : g.h;
  return (
    <div className="arm-card">
      <Logo team={s.team} />
      <span className="t">{s.team} {s.label}{s.p !== undefined && s.name && <b className="p">{Math.round(s.p * 100)}%</b>}</span>
      {s.name ? (s.pid ? <a className="name" href={`#p${s.pid}`}>{s.name}</a> : <span className="name">{s.name}</span>) : <span className="name none">미정</span>}
      <span className="sub-line">{[arm?.hand && !/\([좌우]\)/.test(s.name ?? "") && HAND[arm.hand], s.rest !== null && `${s.rest}일 휴식`].filter(Boolean).join(", ") || "\u00a0"}</span>
      {s.name && !g.pre && <span className="sub-line rank">{book.rank(s.team, s.name, g.date)}</span>}
      {s.name && !g.pre && <span className="sub-line">{st?.n ? `${st.n}번 선발, ${innings(st.outs)}이닝` : "이번 시즌 첫 선발"}</span>}
      {arm?.form && <span className="sub-line">폼 <FormTag form={arm.form} /></span>}
      {!s.name && s.kind === "far" && <span className="sub-line">{book.teamRank(s.team)}</span>}
      {s.kind === "done" && mine.ip && <span className="today-line">이날 {innings(outsOf(mine.ip))}이닝 {mine.er ?? 0}자책 {mine.np ?? "-"}구</span>}
    </div>
  );
}

// ── 타선 ──────────────────────────────────────────────────────────────────
type ArmNow = (ArmForm & { hand: Hand | null }) | null;
interface BatsProps { g: SGame; sides: [Side | null, Side | null]; loading: boolean; sps: [Starter, Starter]; arms: readonly [ArmNow, ArmNow]; index: Index; team: string; base: string; side?: string }
function Bats({ g, sides, loading, sps, arms, index, team, base, side }: BatsProps) {
  if (g.status === "취소") return <p className="empty">취소된 경기예요.</p>;
  if (loading) return <p className="empty">불러오는 중</p>;
  const at = side ? +(side === "home") : g.home === team ? 1 : 0;
  const s = sides[at], sp = sps[at ? 0 : 1], arm = arms[at ? 0 : 1];
  const old = g.date.slice(0, 4) > `${index.season}` && !g.pre;
  return (
    <>
      <div className="seg attack" role="group" aria-label="타선 선택">{[g.away, g.home].map((t, i) => (
        <a key={t} href={`${base}/bats/${i ? "home" : "away"}`} aria-current={at === i ? "true" : undefined}><b>{t} 공격</b><small>상대 선발 {sps[i ? 0 : 1].name ?? "미정"}</small></a>
      ))}</div>
      <div className="facing">
        <div><small>{sp.team} {sp.label}{sp.p !== undefined && sp.name ? ` ${Math.round(sp.p * 100)}%` : ""}{arm?.hand && `, ${HAND[arm.hand]}`}{sp.rest !== null && `, ${sp.rest}일 휴식`}</small>
          {sp.pid ? <a className="name" href={`#p${sp.pid}`}>{sp.name}</a> : <span className={`name${sp.name ? "" : " none"}`}>{sp.name ?? "미정"}</span>}</div>
        {arm?.form && <FormTag form={arm.form} />}
      </div>
      {arm && arm.outings.length > 0 && <Starts list={arm.outings} big />}
      {s && s.batters.length ? (
        <>
          <div className="lineup-head"><h2>{s.team} 타선</h2>{s.recent.pa > 0 && <span>최근 20타석 합산 OPS <b>{rate(s.recent.ops)}</b></span>}</div>
          <Lineup s={s} />
          <p className="fine">
            {s.confirmed ? "선발 라인업이에요." : "라인업 발표 전이라 직전 경기 라인업으로 보여줘요."} {g.pre ? "시범경기 타석만 모은 기록이에요." : `모든 값은 이 경기 전까지의 기록이에요.${old ? ` 새 시즌 기록이 쌓이기 전이라 ${index.season}년 마지막 타석을 보여줘요.` : ""}`}
          </p>
          {s.batters.some((b) => b.hit) && <p className="fine"><b>안타 확률</b>은 상대 선발과의 한 타석에서 안타를 칠 확률, 그 옆은 이 경기에서 하나라도 칠 확률이에요. 시즌 안타 비율과 상대 선발의 피안타 비율로 계산해요. 맞대결은 {index.since.slice(0, 4)}년 {day(index.since)}부터 쌓인 타석이라 참고만 하세요.</p>}
        </>
      ) : <p className="empty">아직 라인업이 없어요.</p>}
    </>
  );
}

const meet = (l: Line) => (l.pa ? `맞대결 ${l.ab}타수 ${l.h}안타${l.hr ? ` ${l.hr}홈런` : ""}` : "첫 맞대결");

function Lineup({ s }: { s: Side }) {
  const p = s.against, hand = p?.hand ? (p.hand === "L" ? "좌투" : "우투") : null;
  return (
    <ol className="list nine">
      {s.batters.map((b, i) => {
        const body = (
          <>
            <span className="who"><i className="ord">{i + 1}</i><b>{b.name}</b>{b.form && b.form.tone !== 0 && <FormTag form={b.form} />}</span>
            {b.hit && <span className="hit"><small>안타 확률</small> <b>{Math.round(b.hit.pa * 100)}%</b><small className="game-hit">경기 {Math.round(b.hit.game * 100)}%</small></span>}
            {b.strip.length ? <Strip kinds={b.strip} /> : <span className="dim no-strip">아직 타석이 없어요</span>}
            <Flow streaks={b.streaks.slice(0, 1)} lately={[]} lead={b.ops === null ? undefined : `최근 OPS ${rate(b.ops)}`} />
            <span className="versus">{hand && b.hand && b.hand.pa > 0 && <span className="vs-hand">{hand} {rate(b.hand.ops)}</span>}{b.sp && <span>{meet(b.sp)}</span>}</span>
          </>
        );
        return <li key={i}>{b.id ? <a className="row at-bat" href={`#${b.id}`}>{body}</a> : <div className="row at-bat">{body}</div>}</li>;
      })}
    </ol>
  );
}
