import type { Book, Flag, RotationCell } from "@/lib/book";
import { slash } from "@/lib/book";
import { Logo } from "./ui";

const ORDER: Flag["kind"][] = ["odd", "four", "new"];
export const Flags = ({ flags }: { flags: Flag[] }) => (flags.length
  ? <>{[...flags].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((f) => <span key={f.text} className={`flag ${f.kind}`}>{f.text}</span>)}</>
  : <span className="dim steady">순번대로</span>);

function Cell({ c, next, on }: { c: RotationCell; next: boolean; on: boolean }) {
  const rest = c.name ? (c.first ? "첫 선발" : `${c.rest}일`) : c.p !== null ? "?" : "";
  return (
    <a href={`#games/${c.date}/${c.id}`} className={`turn${next ? " next" : ""}${c.odd ? " odd" : c.four ? " four" : ""}${on ? " on" : ""}`}
      title={`${slash(c.date)} ${c.home ? "" : "@"}${c.opp}${c.p !== null ? ` 확률 ${Math.round(c.p * 100)}%` : ""}`}>
      <b>{c.name ?? "미정"}</b><small>{slash(c.date)} <em>{rest}</em></small>
    </a>
  );
}
/** 윗줄은 지난 다섯 경기, 아랫줄은 그날부터 다섯 경기의 선발과 휴식일 */
export function RotationGrid({ book, team, date, game }: { book: Book; team: string; date: string; game?: string }) {
  const { past, next, flags } = book.rotation(team, date);
  return (
    <div className="rota">
      <div className="rota-head"><Logo team={team} /><b>{team}</b><Flags flags={flags} /></div>
      {past.length > 0 && <div className="turns">{Array.from({ length: 5 - past.length }, (_, i) => <span key={i} />)}{past.map((c) => <Cell key={c.id} c={c} next={false} on={false} />)}</div>}
      <div className="turns">{next.map((c) => <Cell key={c.id} c={c} next on={c.id === game} />)}</div>
    </div>
  );
}
export const Key = () => <ul className="colors"><li><i className="swatch odd" />순번이 바뀐 자리</li><li><i className="swatch four" />4일 이하로 쉬고 등판</li></ul>;
