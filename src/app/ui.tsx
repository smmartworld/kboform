import type { Cell, Form, OutingCell, Streak } from "@/lib/types";
import { innings, toneOf } from "@/lib/pitch";
import { CODE } from "@/lib/types";

export const rate = (v: number | null) => (v === null ? "-" : v.toFixed(3).replace(/^0/, ""));
export const pct = (x: number, n: number) => (n ? `${Math.round((x / n) * 100)}%` : "-");
export const day = (d: string) => `${+d.slice(5, 7)}.${+d.slice(8)}`;

/** 칸에 쓰는 글자, 색 분류, 읽어주는 이름 */
export const MARK: Record<Cell, [string, string, string]> = {
  HR: ["홈", "hr", "홈런"], "3B": ["3", "xb", "3루타"], "2B": ["2", "xb", "2루타"], "1B": ["안", "hit", "단타"],
  BB: ["볼", "walk", "볼넷"], IBB: ["고", "walk", "고의4구"], HBP: ["사", "walk", "몸에 맞는 공"],
  K: ["삼", "k", "삼진"], OUT: ["아", "out", "아웃"], GB: ["땅", "out", "땅볼 아웃"], FB: ["뜬", "out", "뜬공 아웃"], LD: ["직", "out", "직선타 아웃"], DP: ["병", "dp", "병살"], SF: ["희", "out", "희생플라이"], SH: ["희", "out", "희생번트"], ROE: ["실", "out", "실책 출루"], INT: ["방", "out", "방해 출루"],
};

export function Strip({ kinds, big, on }: { kinds: Cell[]; big?: boolean; on?: number }) {
  return (
    <span className={big ? "strip big" : "strip"} role="img" aria-label={`오래된 순서로 ${kinds.map((k) => MARK[k][2]).join(", ")}`}>
      {kinds.map((k, i) => <i key={i} className={on !== undefined && i < kinds.length - on ? `${MARK[k][1]} past` : MARK[k][1]}>{MARK[k][0]}</i>)}
    </span>
  );
}

const TONE = { "1": "good", "0": "mid", "-1": "bad", "-2": "worst" } as const;
/** 등판 띠. 한 칸이 등판 하나이고 이닝, 실점, 삼진, 투구 수를 위에서부터 적는다 */
export function Outings({ list, big, on }: { list: OutingCell[]; big?: boolean; on?: (x: OutingCell) => boolean }) {
  return (
    <span className={`outings n${list.length > 5 ? 10 : 5}${big ? " big" : ""}`}>
      {list.map((x, i) => (
        <i key={i} className={`${TONE[`${toneOf(x)}`]}${on && !on(x) ? " past" : ""}`} title={`${day(x.date)} ${x.opp}전`}>
          {big && <small>{day(x.date)} {x.opp}</small>}
          <b>{innings(x.outs)}<span>이닝</span></b><b>{x.r ? `${x.r}실점` : "무실점"}</b><span>{x.k}K</span><span>{x.np}구</span>
        </i>
      ))}
    </span>
  );
}

/** 띠 아래 한 줄: 이어지는 흐름과 직전 타석들 */
export function Flow({ streaks, lately, lead }: { streaks: Streak[]; lately: string[]; lead?: string }) {
  return (
    <span className="flow">
      <span>{lead && <em>{lead}</em>}{streaks.map((s) => <b key={s.text} className={s.good ? "good" : "bad"}>{s.text}</b>)}</span>
      <span className="lately">{lately.join(" ")}</span>
    </span>
  );
}

export function FormTag({ form }: { form: Form | null }) {
  if (!form) return <span className="form none">기록 부족</span>;
  return <span className={`form t${form.tone}`}>{form.label}</span>;
}

// eslint-disable-next-line @next/next/no-img-element
export const Logo = ({ team }: { team: string }) => <img className="logo" src={`/logos/${CODE[team]}.png`} alt={team} width={24} height={24} />;
