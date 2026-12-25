"use client";

import { useEffect, useState } from "react";
import type { Flag } from "@/lib/book";
import { slash } from "@/lib/book";
import type { Accuracy, SeasonFile } from "@/lib/starter-types";
import { TEAMS } from "@/lib/types";
import { Key, RotationGrid } from "./RotationGrid";
import { load, type StarterState } from "./useStarter";

type Filter = "all" | Flag["kind"];
const pct = (v: number) => `${Math.round(v * 100)}%`;

export default function Rotation({ state, team, sub }: { state: StarterState; team: string; sub?: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const { book } = state;
  const hit = sub === "accuracy";
  const tabs = <div className="seg two" role="group" aria-label="보기"><a href="#rotation" aria-current={hit ? undefined : "true"}>로테이션</a><a href="#rotation/accuracy" aria-current={hit ? "true" : undefined}>예측 적중률</a></div>;
  if (!book) return <>{tabs}<p className="empty">{state.failed ? "선발 데이터를 불러오지 못했어요. 새로고침해보세요." : "불러오는 중"}</p></>;
  if (hit) return <>{tabs}<Hits file={book.file} seasons={state.info!.seasons} /></>;

  const list = TEAMS.map((t) => ({ team: t as string, flags: book.rotation(t, book.today).flags, ready: book.played(t, book.today).length > 0 || !!book.file.opening?.[t] }));
  if (!list.some((x) => x.ready)) return <>{tabs}<p className="note">시범경기가 끝나면 팀별 개막 로테이션을 추정해서 보여줘요. 팀마다 5경기를 치르면 그때부터 실제 순번으로 바뀌어요.</p></>;
  // 개막 첫 주에는 순번이랄 게 없어서 꼬임 표시와 골라 보기를 빼고 추정이라는 말만 한 번 한다
  const early = !TEAMS.some((t) => book.rotation(t, book.today).ready), pct5 = book.file.openingAccuracy?.bySlot;
  const has = (f: Flag[], k: Filter) => k === "all" || f.some((x) => x.kind === k);
  const count = (k: Filter) => list.filter((x) => has(x.flags, k)).length;
  // 응원팀을 맨 위에, 나머지는 정해 둔 팀 순서대로. 꼬인 팀은 위의 버튼으로 골라 본다
  const rows = list.filter((x) => has(x.flags, filter)).sort((a, b) => +(b.team === team) - +(a.team === team));
  return (
    <>
      {tabs}
      <h1 className="page">10개 팀 로테이션</h1>
      {early ? <p className="dim">시범경기 등판만 보고 추정한 개막 5경기 선발이에요. 퍼센트는 그 투수가 나올 확률이에요.{pct5 && ` 지난 시즌들로 시험해보니 개막전은 ${pct(pct5[0])}, 5차전은 ${pct(pct5[4])} 맞았어요.`}</p> : <>
      <p className="dim">윗줄은 지난 5경기, 아랫줄은 앞으로 5경기예요. 순번이 바뀐 자리만 주황색으로 칠했어요.</p>
      <div className="chips" role="group" aria-label="골라 보기">
        {([["all", "전체"], ["odd", "꼬임·6선발"], ["four", "4일턴"], ["new", "새 선발"]] as [Filter, string][]).map(([k, t]) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{t} {count(k)}</button>)}
      </div>
      <Key /></>}
      <div className="rotas">{rows.map((x) => <RotationGrid key={x.team} book={book} team={x.team} date={book.today} quiet={early} />)}</div>
      {!rows.length && <p className="empty">지금은 해당하는 팀이 없어요.</p>}
      <p className="fine">{!early && "날짜 옆 숫자는 며칠 쉬고 나오는지예요. "}예상 선발의 확률이 35%보다 낮으면 미정으로 두고, 칸을 누르면 후보와 확률이 나와요.{!early && " 새 선발은 이번 시즌 첫 선발이거나 20일 넘게 쉬고 나온 투수예요."}</p>
    </>
  );
}

function Hits({ file, seasons }: { file: SeasonFile; seasons: number[] }) {
  const [prev, setPrev] = useState<Accuracy | null | undefined>(undefined);
  const before = seasons.filter((y) => y < file.season).at(-1);
  useEffect(() => {
    if (file.accuracy || !before) return;
    let live = true;
    load<SeasonFile>(`starter/season-${before}.json`).then((f) => live && setPrev(f.accuracy), () => live && setPrev(null));
    return () => { live = false; };
  }, [file, before]);
  const a = file.accuracy ?? prev;
  if (a === undefined && before) return <p className="empty">불러오는 중</p>;
  if (!a) return <p className="empty">아직 채점할 경기가 부족해요.</p>;
  const rows = Object.entries(a.byHorizon), sum = (k: "n" | "top1" | "top3" | "old") => rows.reduce((t, [, s]) => t + s[k], 0);
  const meter = (v: number) => <><span className="meter"><i style={{ width: pct(v) }} /></span><b>{pct(v)}</b></>;
  return (
    <div className="hits">
      <h1 className="page">예측 적중률</h1>
      <p className="dim">{!file.accuracy && "새 시즌 경기가 쌓이기 전이라 지난 시즌 결과를 보여줘요. "}{a.method === "forward" && a.from ? `${a.season} 시즌 ${slash(a.from)} 이후 경기를, 매번 그 전까지의 기록만으로 학습해서 다시 예측한 결과예요.` : `${a.season} 시즌 경기를 그 시점에 알 수 있던 정보만으로 예측한 결과예요.`} 예고 선발은 빼고 예측만 채점했어요.</p>
      <section><h2>몇 경기 뒤를 예측했을 때</h2>
        <table><thead><tr><th>예측 대상</th><th>1순위 적중</th><th>3순위 안</th><th>예전 앱</th></tr></thead><tbody>
          {rows.map(([h, s]) => <tr key={h}><th scope="row">{h === "1" ? "다음 경기" : `${h}경기 뒤`}</th><td>{meter(s.top1 / s.n)}</td><td>{pct(s.top3 / s.n)}</td><td className="dim">{s.old ? pct(s.old / s.n) : "-"}</td></tr>)}
          <tr className="sum"><th scope="row">평균</th><td>{meter(sum("top1") / sum("n"))}</td><td>{pct(sum("top3") / sum("n"))}</td><td className="dim">{sum("old") ? pct(sum("old") / sum("n")) : "-"}</td></tr>
        </tbody></table></section>
      <section><h2>확률을 믿어도 되는지</h2><p className="dim">화면의 확률과 실제로 맞은 비율이 비슷할수록 믿을 만해요.</p>
        <table><thead><tr><th>표시된 확률</th><th>예측 수</th><th>평균 확률</th><th>실제 적중</th></tr></thead><tbody>
          {a.bins.filter((b) => b.n).map((b) => <tr key={b.lo}><th scope="row">{b.lo ? `${pct(b.lo)} 이상` : ""}{b.lo && b.hi < 1 ? " " : ""}{b.hi < 1 ? `${pct(b.hi)} 미만` : ""}</th><td>{b.n}</td><td>{pct(b.p)}</td><td><b>{pct(b.hit)}</b></td></tr>)}
        </tbody></table></section>
      <details><summary>최근 채점 (2경기 뒤 예측)</summary>
        <table><thead><tr><th>날짜</th><th>팀</th><th>예측</th><th>확률</th><th>실제</th></tr></thead><tbody>
          {a.log.slice(0, 30).map((l) => <tr key={l.date + l.team}><td>{slash(l.date)}</td><td>{l.team}</td><td>{l.pick}</td><td>{pct(l.p)}</td><td className={l.pick === l.actual ? "right" : "dim"}>{l.actual}</td></tr>)}
        </tbody></table></details>
    </div>
  );
}
