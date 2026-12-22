"use client";

import { useEffect, useState } from "react";
import type { Detail as Data, Index, Line, Pa, Summary } from "@/lib/types";
import Curve from "./Curve";
import { cellOf } from "@/lib/stats";
import { day, Flow, FormTag, Logo, MARK, pct, rate, Strip } from "./ui";

export const bases = (b: number) => (b === 7 ? "만루" : b ? `${[1, 2, 3].filter((x) => b & (1 << (x - 1))).join("·")}루` : "주자 없음");
export const WEEK = "일월화수목금토";

export default function Detail({ p, index, back }: { p: Summary; index: Index; back: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/data/players/${p.id}.json`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d) => live && setData(d), () => live && setFailed(true));
    return () => { live = false; };
  }, [p.id]);

  const f = p.form, since = index.since;
  const span = p.from === p.last ? day(p.last) : `${day(p.from)}~${day(p.last)}`;
  const n = p.recent.pa;
  return (
    <article className="detail">
      <a className="back" href={`#${back}`}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2 3.5 6l4 4" /></svg>{/^(batters|pitchers)/.test(back) ? "목록" : /^p\d/.test(back) ? "투수" : "경기"}</a>
      <div className="title"><Logo team={p.team} /><h1>{p.name}</h1><span>{p.team} {p.pos}{p.no !== null && ` No.${p.no}`}</span></div>

      <section className="now">
        <div className="now-head"><h2>최근 {n}타석</h2><span>{span}</span></div>
        <Strip kinds={p.strip} big />
        <Flow streaks={p.streaks} lately={p.lately} />
        <dl className="big4">
          {([["타율", p.recent.avg], ["출루율", p.recent.obp], ["장타율", p.recent.slg], ["OPS", p.recent.ops]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{rate(v)}</dd></div>)}
        </dl>
        <p className="counts">{p.recent.ab}타수 {p.recent.h}안타, 홈런 {p.recent.hr}, 볼넷·사구 {p.recent.bb}, 삼진 {p.recent.k}</p>
      </section>

      <section>
        <h2 className="form-h">폼 <FormTag form={f} /></h2>
        {f ? (
          <>
            <p className="say">{f.pct >= 50 ? `이 선수의 모든 20타석 구간 중 상위 ${Math.max(1, 100 - f.pct)}%에 드는 성적이에요.` : `이 선수의 모든 20타석 구간 중 하위 ${f.pct}%에 드는 성적이에요.`}</p>
            {data?.notes.map((x) => <p className="say" key={x}>{x}</p>)}
            {data && !data.notes.length && <p className="say dim">삼진과 볼넷 비율은 평소와 크게 다르지 않아요.</p>}
          </>
        ) : <p className="say dim">{n < 20 ? "20타석을 채우면 폼을 볼 수 있어요." : "기록이 100타석을 넘으면 폼을 판단해요."}</p>}
        {data && data.curve.length > 9 && <Curve points={data.curve} base={p.season.ops} />}
      </section>

      {failed && <p className="empty">상세 기록을 불러오지 못했어요. 새로고침해보세요.</p>}
      {data && (
        <>
          <section>
            <h2>기간별 비교</h2>
            <Compare p={p} data={data} index={index} />
          </section>
          <section>
            <h2>좌투·우투 상대</h2>
            <Splits data={data} since={since} />
          </section>
          <section>
            <h2>타석 기록</h2>
            <Log pas={all ? data.pas : data.pas.slice(0, 20)} />
            {!all && data.pas.length > 20 && <button className="btn" onClick={() => setAll(true)}>{data.pas.length}타석까지 보기</button>}
          </section>
        </>
      )}
    </article>
  );
}

function Compare({ p, data, index }: { p: Summary; data: Data; index: Index }) {
  const s = p.season, b = data.before, sr = index.series[p.team];
  const cols: [string, Line][] = [["이번 시리즈", p.series], ["최근 7일", p.week], [`${p.recent.pa}타석`, p.recent]];
  const rows: [string, (l: Line) => string, string][] = [
    ["OPS", (l) => rate(l.ops), rate(s.ops)],
    ["타율", (l) => rate(l.avg), rate(s.avg)],
    ["출루율", (l) => rate(l.obp), rate(s.obp)],
    ["장타율", (l) => rate(l.slg), rate(s.slg)],
    ["안타/타수", (l) => (l.pa ? `${l.h}/${l.ab}` : "-"), `${s.h}안타`],
    ["홈런", (l) => (l.pa ? `${l.hr}` : "-"), `${s.hr}`],
    ["삼진 비율", (l) => pct(l.k, l.pa), pct(b.k, b.pa)],
    ["볼넷·사구", (l) => pct(l.bb, l.pa), pct(b.bb, b.pa)],
  ];
  return (
    <>
      <table className="cmp">
        <thead><tr><th scope="col"><span className="sr">항목</span></th>{cols.map(([k]) => <th key={k} scope="col">{k}</th>)}<th scope="col">시즌</th></tr></thead>
        <tbody>{rows.map(([k, f, z]) => <tr key={k}><th scope="row">{k}</th>{cols.map(([c, l]) => <td key={c} className="me">{f(l)}</td>)}<td>{z}</td></tr>)}</tbody>
      </table>
      <p className="fine">이번 시리즈는 {p.team}의 {sr.from === sr.to ? day(sr.from) : `${day(sr.from)}~${day(sr.to)}`} {sr.opp}전, 최근 7일은 {day(index.weekFrom)}~{day(index.through)}이에요. 삼진과 볼넷의 시즌 비율은 최근 {p.recent.pa}타석을 뺀 값이에요.</p>
    </>
  );
}

function Splits({ data, since }: { data: Data; since: string }) {
  const rows = [["좌투", data.vsL], ["우투", data.vsR]] as const;
  const few = rows.filter(([, l]) => l.pa < 100).map(([k]) => k);
  return (
    <>
      <table className="cmp">
        <thead><tr><th scope="col"><span className="sr">상대</span></th><th scope="col">OPS</th><th scope="col">타율</th><th scope="col">홈런</th><th scope="col">삼진</th><th scope="col">타석</th></tr></thead>
        <tbody>{rows.map(([k, l]) => <tr key={k}><th scope="row">{k}</th><td className="me">{rate(l.ops)}</td><td>{rate(l.avg)}</td><td>{l.hr}</td><td>{pct(l.k, l.pa)}</td><td>{l.pa}</td></tr>)}</tbody>
      </table>
      <p className="fine">{since.slice(0, 4)}년 {day(since)}부터 쌓인 타석이고, 언더투수는 우투에 넣었어요.{few.length > 0 && ` ${few.join("·")} 상대는 100타석이 안 돼서 참고만 하세요.`}</p>
    </>
  );
}

function Log({ pas }: { pas: Pa[] }) {
  const games: Pa[][] = [];
  for (const x of pas) if (games.at(-1)?.[0].game === x.game) games.at(-1)!.push(x); else games.push([x]);
  return (
    <div className="log">
      {games.map((g) => (
        <div key={g[0].game}>
          <h3>{day(g[0].date)} ({WEEK[new Date(g[0].date).getUTCDay()]}) <span>{g[0].home ? "" : "@"}{g[0].opp}</span></h3>
          <ul>{g.map((x, i) => (
            <li key={i}>
              <span className="inn">{x.inn}회</span>
              <Strip kinds={[cellOf(x.text)]} />
              <span className="res"><b>{x.text.replace(/\s*\((?!홈런거리).*?\)/g, "").replace("홈런거리:", "")}</b><small>{x.outs ? `${x.outs}사` : "무사"} {bases(x.bases)}</small></span>
              <span className="pit"><b>{x.pitcher}</b><small>{x.pitches ? `${x.pitches}구째` : ""}{x.speed && x.type ? `, ${x.type} ${x.speed}km` : ""}</small></span>
              <span className="sr">{MARK[x.kind][2]}</span>
            </li>
          ))}</ul>
        </div>
      ))}
    </div>
  );
}
