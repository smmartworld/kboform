import type { Book, Starter } from "@/lib/book";
import { OTHER, outsOf, reason, slash } from "@/lib/book";
import type { SGame } from "@/lib/starter-types";
import { innings } from "@/lib/pitch";
import { Logo } from "./ui";

export const num = (v: number | null, d: number) => (v === null ? "-" : v.toFixed(d).replace(/^-(0\.0+)$/, "$1"));

/** 예고 선발이 없는 경기에만 나오는 후보와 확률 */
export function Candidates({ g, a, h, book }: { g: SGame; a: Starter; h: Starter; book: Book }) {
  const far = a.kind === "far" || h.kind === "far", spring = a.spring || h.spring, hits = book.file.openingAccuracy;
  if (!a.ranked && !h.ranked) return g.status === "예정" && !g.pre && !a.name && !h.name ? <p className="note">개막 5경기 선발은 시범경기가 끝나면 추정해서 보여줘요.</p> : null;
  const col = (s: Starter) => (
    <div>
      <h3><Logo team={s.team} />{s.team}</h3>
      {!s.ranked ? <p className="dim">{s.name ? `${s.name} ${s.label}` : ""}</p> : s.ranked.filter((x) => x.p >= 0.03).slice(0, far ? 7 : 5).map((x) => {
        const id = book.pid(s.team, x.name), war = x.name === OTHER ? null : book.stats(s.team, x.name, g.date).war;
        const why = [!far && reason(x), war !== null && `WAR ${num(war, 1)}`, s.top && x !== s.top && x.name !== OTHER && x.p > s.top.p && "가까운 다른 날 등판 예상"].filter(Boolean).join(", ");
        return (
          <div key={x.name} className={`cand${x === s.top ? " pick" : ""}`}>
            {id ? <a href={`#p${id}`}>{x.name}</a> : <span>{x.name}</span>}<b>{Math.round(x.p * 100)}%</b>
            <span className="bar"><i style={{ width: `${Math.max(2, x.p * 100)}%` }} /></span><small>{why}</small>
          </div>
        );
      })}
    </div>
  );
  return (
    <section className="part"><h2>선발 확률</h2>
      {far && <p className="dim">열 경기 넘게 남아서 한 명을 짚기는 일러요. 지금 로테이션으로 본 후보와 전력만 참고하세요.</p>}
      {spring && <p className="dim">개막 직후라 시범경기 등판만 보고 추정했어요.{hits && ` 지난 시즌들로 시험해보니 개막전은 ${Math.round(hits.bySlot[0] * 100)}%, 5차전은 ${Math.round(hits.bySlot[4] * 100)}% 맞았어요.`}</p>}
      <div className="pair">{col(a)}{col(h)}</div>
    </section>
  );
}

/** 두 선발의 시즌 기록을 맞대어 본다. 나은 쪽을 진하게 칠한다 */
export function Versus({ g, a, h, book }: { g: SGame; a: Starter; h: Starter; book: Book }) {
  if (!a.name && !h.name) return null;
  const x = a.name ? book.stats(a.team, a.name, g.date) : null, y = h.name ? book.stats(h.team, h.name, g.date) : null;
  if (!x?.n && !y?.n) return <p className="note">두 선발 모두 이번 시즌 선발 기록이 없어요.</p>;
  const rows: [string, (s: NonNullable<typeof x>) => number | null, number, (v: number | null) => string][] = [
    ["평균자책점", (s) => s.era, -1, (v) => num(v, 2)], ["FIP", (s) => s.fip, -1, (v) => num(v, 2)], ["WHIP", (s) => s.whip, -1, (v) => num(v, 2)], ["WAR 추정", (s) => s.war, 1, (v) => num(v, 1)],
    ["삼진율", (s) => s.k, 1, (v) => (v === null ? "-" : `${num(v, 1)}%`)], ["사사구율", (s) => s.bb, -1, (v) => (v === null ? "-" : `${num(v, 1)}%`)],
  ];
  const p = a.name ? book.against(a.team, a.name, g.home, g.date) : null, q = h.name ? book.against(h.team, h.name, g.away, g.date) : null;
  const met = (l: typeof p) => (l?.n ? <><span>{num(l.era, 2)}</span><small>{l.n}경기 {innings(l.outs)}이닝</small></> : <small>{l ? "올해 첫 대결" : "-"}</small>);
  return (
    <table className="versus-table"><thead className="sr"><tr><th>{a.name ?? "미정"}</th><th>시즌 기록</th><th>{h.name ?? "미정"}</th></tr></thead><tbody>
      {rows.map(([t, f, good, show]) => {
        const v = x?.n ? f(x) : null, w = y?.n ? f(y) : null, best = (p: number | null, q: number | null) => (good && p !== null && q !== null && show(p) !== show(q) && (good > 0 ? p > q : p < q) ? "best" : undefined);
        return <tr key={t}><td className={best(v, w)}><span>{v === null ? "-" : show(v)}</span></td><th scope="row">{t}</th><td className={best(w, v)}><span>{w === null ? "-" : show(w)}</span></td></tr>;
      })}
      {(p?.n || q?.n) ? <tr className="met"><td>{met(p)}</td><th scope="row">이 팀 상대 ERA</th><td>{met(q)}</td></tr> : null}
    </tbody></table>
  );
}

/** 접어 둔 기록: 최근 선발 등판 표와 계산 방법 */
export function More({ g, a, h, book }: { g: SGame; a: Starter; h: Starter; book: Book }) {
  if (!a.name && !h.name) return null;
  const recent = (s: Starter) => {
    if (!s.name) return null;
    const list = book.starts(s.team, s.name, g.date).slice(-5).reverse();
    return (
      <div key={s.team}><h3><Logo team={s.team} />{s.name}</h3>
        {list.length ? <table><thead><tr><th>날짜</th><th>상대</th><th>이닝</th><th>자책</th><th>안타</th><th>투구</th><th>휴식</th></tr></thead><tbody>
          {list.map((r) => <tr key={r.id}><td>{slash(r.date)}</td><td>{r.opp}</td><td>{r.line.ip ? innings(outsOf(r.line.ip)) : "-"}</td><td>{r.line.er ?? "-"}</td><td>{r.line.h ?? "-"}</td><td>{r.line.np ?? "-"}</td><td>{r.rest === null ? "-" : `${r.rest}일`}</td></tr>)}
        </tbody></table> : <p className="dim">이번 시즌 선발 등판이 없어요.</p>}
      </div>
    );
  };
  return (
    <details className="more"><summary>선발 등판 표와 기록 설명</summary>
      <div className="recent">{recent(a)}{recent(h)}</div>
      <p className="fine">이 경기 전까지의 선발 등판만 계산했어요. WAR은 KBO 기록으로 추정한 값이고 네이버 WAR과 평균 0.2 정도 차이 나요. 전력 순위는 3경기 이상 던진 선발을 9이닝당 WAR로 줄 세운 거예요. WHIP에는 몸에 맞는 공이 포함돼 공식 기록보다 조금 높아요.</p>
    </details>
  );
}
