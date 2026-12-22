"use client";

import { useEffect, useState } from "react";
import type { Index, Line, PitchLine, PitcherDetail as Data, PitcherSummary } from "@/lib/types";
import { calendar, CALENDAR, era, innings, restOf } from "@/lib/pitch";
import { cellOf } from "@/lib/stats";
import { bases, WEEK } from "./Detail";
import { handTag } from "./Pitchers";
import { Calendar, ColorKey, day, FormTag, Logo, MARK, Outings, pct, rate, Starts, Strip } from "./ui";

const per9 = (l: PitchLine) => (l.outs ? ((l.vs.k * 27) / l.outs).toFixed(1) : "-");

export default function PitcherDetail({ p, index, back, on }: { p: PitcherSummary; index: Index; back: string; on: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const few = p.role === "선발" ? 2 : 5;
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/data/pitchers/${p.id}.json`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d) => live && setData(d), () => live && setFailed(true));
    return () => { live = false; };
  }, [p.id]);

  const r = p.recent, s = p.season, f = p.form, rest = restOf(p.outings, on), n = r.g, list = p.outings.slice(-n);
  const record = [`${s.g}경기`, `${s.w}승 ${s.l}패`, s.s && `${s.s}세이브`, s.h && `${s.h}홀드`].filter(Boolean).join(" ");
  // 표본이 어느 정도 쌓였을 때만 ERA와 FIP의 차이를 말한다
  const diff = s.outs >= 90 && s.era !== null && s.fip !== null ? s.fip - s.era : 0;
  const luck = diff >= 1 ? `시즌 FIP가 ERA보다 ${diff.toFixed(2)} 높아요. 수비나 운의 도움을 받았을 수 있어요.` : diff <= -1 ? `시즌 FIP가 ERA보다 ${(-diff).toFixed(2)} 낮아요. 투구 내용보다 점수를 많이 줬을 수 있어요.` : "";
  const days = calendar(p.outings, on), starts = p.outings.filter((x) => x.sp).slice(-5), mean = (f: (x: (typeof starts)[0]) => number) => Math.round(starts.reduce((a, x) => a + f(x), 0) / starts.length);
  return (
    <article className="detail">
      <a className="back" href={`#${back}`}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2 3.5 6l4 4" /></svg>{/^(batters|pitchers)/.test(back) ? "목록" : "경기"}</a>
      <div className="title"><Logo team={p.team} /><h1>{p.name}</h1><span>{[p.team, p.role, handTag(p)].filter(Boolean).join(" ")}</span></div>

      <section className="now">
        <div className="now-head"><h2>최근 {n}번 등판</h2><span>{list.length > 1 ? `${day(list[0].date)}~${day(p.last)}` : day(p.last)}</span></div>
        {p.role === "선발" ? <Starts list={list} big /> : <Outings list={list} />}
        <ColorKey role={p.role} />
        {p.streaks.length > 0 && <span className="flow"><span>{p.streaks.map((x) => <b key={x.text} className={x.good ? "good" : "bad"}>{x.text}</b>)}</span></span>}
        <dl className="big4">
          {([["ERA", era(r.era)], ["FIP", era(r.fip)], ["WHIP", era(r.whip)], ["9이닝당 삼진", per9(r)]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="counts">{innings(r.outs)}이닝 {r.r}실점 ({r.er}자책), 안타 {r.vs.h}, 홈런 {r.vs.hr}, 볼넷·사구 {r.vs.bb}, 삼진 {r.vs.k}</p>
        <p className="counts">시즌 {record}, {innings(s.outs)}이닝 ERA {era(s.era)} FIP {era(s.fip)}</p>
        {luck && <p className="say">{luck}</p>}
      </section>

      <section>
        <h2>{p.role === "불펜" ? `최근 ${CALENDAR}일` : "휴식과 투구 수"}</h2>
        {p.role === "불펜" && <Calendar list={p.outings} days={days} big />}
        <dl className={p.role === "불펜" ? "trio four" : "trio"}>
          <div><dt>{day(on)} 경기 전</dt><dd>{rest.text}</dd></div>
          {p.role === "불펜" ? <><div><dt>최근 3일</dt><dd>{rest.d3}구</dd></div><div><dt>최근 7일</dt><dd>{rest.d7}구</dd></div><div><dt>{CALENDAR}일 중</dt><dd>{new Set(p.outings.map((x) => x.date).filter((d) => days.includes(d))).size}번 등판</dd></div></>
            : <><div><dt>직전 투구 수</dt><dd>{list[list.length - 1].np}구</dd></div><div><dt>최근 선발 평균</dt><dd>{innings(mean((x) => x.outs))}이닝 {mean((x) => x.np)}구</dd></div></>}
        </dl>
      </section>

      <section>
        <h2 className="form-h">폼 <FormTag form={f} /></h2>
        {f ? <p className="say">{f.pct >= 50 ? `이 투수의 모든 ${n}번 등판 구간 중 상위 ${Math.max(1, 100 - f.pct)}%에 드는 투구예요.` : `이 투수의 모든 ${n}번 등판 구간 중 하위 ${f.pct}%에 드는 투구예요.`}</p>
          : <p className="say dim">{p.role === "선발" ? "10번" : "25번"} 이상 등판하면 폼을 볼 수 있어요.</p>}
        {data?.notes.map((x) => <p className="say" key={x}>{x}</p>)}
        {f && data && !data.notes.length && <p className="say dim">삼진과 볼넷 비율은 평소와 크게 다르지 않아요.</p>}
      </section>

      <section>
        <h2>기간별 비교</h2>
        <Compare p={p} index={index} />
      </section>

      {failed && <p className="empty">상세 기록을 불러오지 못했어요. 새로고침해보세요.</p>}
      {data && (
        <>
          {data.vsL.pa + data.vsR.pa > 0 && <section><h2>좌타·우타 상대</h2><Splits data={data} /></section>}
          <section>
            <h2>상대한 타석</h2>
            <Log p={p} data={data} count={all ? data.log.length : few} />
            {!all && data.log.length > few && <button className="btn" onClick={() => setAll(true)}>{data.log.length}번 등판까지 보기</button>}
          </section>
        </>
      )}
    </article>
  );
}

function Compare({ p, index }: { p: PitcherSummary; index: Index }) {
  const sr = index.series[p.team], cols: [string, PitchLine][] = [["이번 시리즈", p.series], ["최근 7일", p.week], [`${p.recent.g}번 등판`, p.recent], ["시즌", p.season]];
  const rows: [string, (l: PitchLine) => string][] = [
    ["ERA", (l) => era(l.era)], ["FIP", (l) => era(l.fip)], ["WHIP", (l) => era(l.whip)], ...(p.role === "선발" ? [["삼진-볼넷", (l) => (l.vs.pa ? `${Math.round(((l.vs.k - l.walks) / l.vs.pa) * 100)}%` : "-")] as [string, (l: PitchLine) => string]] : []), ["이닝", (l) => (l.g ? innings(l.outs) : "-")], ["실점(자책)", (l) => (l.g ? `${l.r}(${l.er})` : "-")],
    ["피안타율", (l) => rate(l.vs.avg)], ["피OPS", (l) => rate(l.vs.ops)], ["피홈런", (l) => (l.g ? `${l.vs.hr}` : "-")], ["삼진 비율", (l) => pct(l.vs.k, l.vs.pa)], ["볼넷·사구", (l) => pct(l.vs.bb, l.vs.pa)],
  ];
  return (
    <>
      <table className="cmp">
        <thead><tr><th scope="col"><span className="sr">항목</span></th>{cols.map(([k]) => <th key={k} scope="col">{k}</th>)}</tr></thead>
        <tbody>{rows.map(([k, f]) => <tr key={k}><th scope="row">{k}</th>{cols.map(([c, l], i) => <td key={c} className={i < 3 ? "me" : undefined}>{f(l)}</td>)}</tr>)}</tbody>
      </table>
      <p className="fine">이번 시리즈는 {p.team}의 {sr.from === sr.to ? day(sr.from) : `${day(sr.from)}~${day(sr.to)}`} {sr.opp}전, 최근 7일은 {day(index.weekFrom)}~{day(index.through)}이에요. 등판이 없으면 -로 나와요.{p.role === "선발" && " 삼진-볼넷은 삼진 비율에서 볼넷 비율을 뺀 값이고, 높을수록 좋아요. 2026년 선발에게는 이후 ERA와 가장 잘 맞은 지표였어요."}</p>
    </>
  );
}

function Splits({ data }: { data: Data }) {
  const rows: [string, Line][] = [["좌타", data.vsL], ["우타", data.vsR]], few = rows.filter(([, l]) => l.pa < 100).map(([k]) => k);
  return (
    <>
      <table className="cmp">
        <thead><tr><th scope="col"><span className="sr">상대</span></th><th scope="col">피OPS</th><th scope="col">피안타율</th><th scope="col">피홈런</th><th scope="col">삼진</th><th scope="col">타석</th></tr></thead>
        <tbody>{rows.map(([k, l]) => <tr key={k}><th scope="row">{k}</th><td className="me">{rate(l.ops)}</td><td>{rate(l.avg)}</td><td>{l.hr}</td><td>{pct(l.k, l.pa)}</td><td>{l.pa}</td></tr>)}</tbody>
      </table>
      <p className="fine">시즌 전체 기록이고, 양타는 투수의 반대 손으로 계산했어요.{data.unknown > 0 && ` 치는 손을 모르는 ${data.unknown}타석은 뺐어요.`}{few.length > 0 && ` ${few.join("·")} 상대는 100타석이 안 돼서 참고만 하세요.`}</p>
    </>
  );
}

function Log({ p, data, count }: { p: PitcherSummary; data: Data; count: number }) {
  const cells = [...p.outings].reverse();
  return (
    <div className="log">
      {data.log.slice(0, count).map(({ game, pas }, i) => {
        const x = cells[i];
        return (
          <div key={game}>
            <h3>{day(x.date)} ({WEEK[new Date(x.date).getUTCDay()]}) <span>{x.home ? "" : "@"}{x.opp}</span><span className="sum">{innings(x.outs)}이닝 {x.r ? `${x.r}실점` : "무실점"} {x.k}K {x.np}구{x.dec && ` ${{ 승: "승리", 패: "패전", 세: "세이브", 홀: "홀드" }[x.dec]}`}</span></h3>
            <ul>{pas.map((y, k) => {
              const c = cellOf(y.text);
              return (
                <li key={k}>
                  <span className="inn">{y.inn}회</span>
                  <Strip kinds={[c]} />
                  <span className="res"><b>{y.text.replace(/\s*\((?!홈런거리).*?\)/g, "").replace("홈런거리:", "")}</b><small>{y.outs ? `${y.outs}사` : "무사"} {bases(y.bases)}</small></span>
                  <span className="pit"><b>{y.batter}</b><small>{[y.bat && (y.bat === "L" ? "좌타" : "우타"), y.pitches && `${y.pitches}구째`].filter(Boolean).join(" ")}</small></span>
                  <span className="sr">{MARK[c][2]}</span>
                </li>
              );
            })}</ul>
          </div>
        );
      })}
    </div>
  );
}
