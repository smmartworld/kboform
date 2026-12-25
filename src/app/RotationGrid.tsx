import type { Book, Flag, RotationCell } from "@/lib/book";
import { dayNum, slash } from "@/lib/book";
import { Logo } from "./ui";

const ORDER: Flag["kind"][] = ["odd", "four", "new"];
export const Flags = ({ flags, ready = true }: { flags: Flag[]; ready?: boolean }) => (!ready ? <span className="dim steady">시범경기로 추정</span> : flags.length
  ? <>{[...flags].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((f) => <span key={f.text} className={`flag ${f.kind}`}>{f.text}</span>)}</>
  : <span className="dim steady">순번대로</span>);

const broke = (l: RotationCell[], i: number) => i > 0 && dayNum(l[i].date) - dayNum(l[i - 1].date) > 1;
function Cell({ c, next, on, off }: { c: RotationCell; next: boolean; on: boolean; /** 바로 앞에 경기 없는 날이 있었다 */ off: boolean }) {
  const rest = c.name ? (c.first ? (c.p !== null ? `${Math.round(c.p * 100)}%` : "첫 선발") : `${c.rest}일`) : c.p !== null ? "?" : "";
  return (
    <a href={`#games/${c.date}/${c.id}`} className={`turn${next ? " next" : ""}${c.odd ? " odd" : c.four ? " four" : ""}${on ? " on" : ""}${off ? " after-off" : ""}`}
      title={`${slash(c.date)} ${c.home ? "" : "@"}${c.opp}${c.p !== null ? ` 확률 ${Math.round(c.p * 100)}%` : ""}`}>
      <b>{c.name ?? "미정"}</b><small>{slash(c.date)} <em>{rest}</em></small>
    </a>
  );
}
/** 윗줄은 지난 다섯 경기, 아랫줄은 그날부터 다섯 경기의 선발과 휴식일 */
export function RotationGrid({ book, team, date, game, quiet }: { book: Book; team: string; date: string; game?: string; /** 추정이라는 말을 줄마다 되풀이하지 않는다 */ quiet?: boolean }) {
  const { past, next, flags, ready } = book.rotation(team, date);
  return (
    <div className="rota">
      <div className="rota-head"><Logo team={team} /><b>{team}</b>{!quiet && <Flags flags={flags} ready={ready} />}</div>
      {past.length > 0 && <div className="turns">{Array.from({ length: 5 - past.length }, (_, i) => <span key={i} />)}{past.map((c, i) => <Cell key={c.id} c={c} next={false} on={false} off={broke(past, i)} />)}</div>}
      <div className="turns">{next.map((c, i) => <Cell key={c.id} c={c} next on={c.id === game} off={broke(next, i)} />)}</div>
    </div>
  );
}
export const Key = () => <ul className="colors"><li><i className="swatch odd" />순번이 바뀐 자리</li><li><i className="swatch four" />4일 이하로 쉬고 등판</li><li><i className="off-key" />월요일·취소 등 경기 없는 날</li></ul>;
