import { Fragment } from "react";
import type { Cell, Form, OutingCell, Role, Streak } from "@/lib/types";
import { gap, innings, toneOf } from "@/lib/pitch";
import { CODE } from "@/lib/types";

/** 이 기기에만 기억하는 값 */
export const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저 */ } },
};
export const rate = (v: number | null) => (v === null ? "-" : v.toFixed(3).replace(/^0/, ""));
export const pct = (x: number, n: number) => (n ? `${Math.round((x / n) * 100)}%` : "-");
export const day = (d: string) => `${+d.slice(5, 7)}.${+d.slice(8)}`;

/** 칸에 쓰는 글자, 색 분류, 읽어주는 이름 */
export const MARK: Record<Cell, [string, string, string]> = {
  HR: ["홈", "hr", "홈런"], "3B": ["3", "xb", "3루타"], "2B": ["2", "xb", "2루타"], "1B": ["안", "hit", "단타"],
  BB: ["볼", "walk", "볼넷"], IBB: ["고", "walk", "고의4구"], HBP: ["사", "walk", "몸에 맞는 공"],
  K: ["삼", "k", "삼진"], OUT: ["아", "out", "아웃"], GB: ["땅", "out", "땅볼 아웃"], FB: ["뜬", "out", "뜬공 아웃"], LD: ["직", "out", "직선타 아웃"], DP: ["병", "dp", "병살"], SF: ["희", "out", "희생플라이"], SH: ["희", "out", "희생번트"], ROE: ["실", "out", "실책 출루"], INT: ["방", "out", "방해 출루"],
};

export function Strip({ kinds, big, mini, on }: { kinds: Cell[]; big?: boolean; /** 글자 없이 색만 */ mini?: boolean; on?: number }) {
  return (
    <span className={big ? "strip big" : mini ? "strip mini" : "strip"} role="img" aria-label={`오래된 순서로 ${kinds.map((k) => MARK[k][2]).join(", ")}`}>
      {kinds.map((k, i) => <i key={i} className={on !== undefined && i < kinds.length - on ? `${MARK[k][1]} past` : MARK[k][1]}>{!mini && MARK[k][0]}</i>)}
    </span>
  );
}

const TONE = { "1": "good", "0": "mid", "-1": "bad", "-2": "worst" } as const;
const runs = (r: number) => (r ? `${r}실점` : "무실점");
function Cell({ x, dated, dim }: { x: OutingCell; dated?: boolean; dim?: boolean }) {
  return (
    <i className={`${TONE[`${toneOf(x)}`]}${dim ? " past" : ""}`} title={`${day(x.date)} ${x.opp}전`}>
      {dated && <small>{day(x.date)} {x.opp}</small>}
      <b>{innings(x.outs)}<em>이닝</em></b><b>{x.r ? <>{x.r}<em>실점</em></> : "무실점"}</b><span className="sub"><span>{x.np}구</span> <span>{x.k}K</span></span>
    </i>
  );
}
/** 선발 띠. 이닝과 실점을 크게 쓰고, 칸 사이에 며칠 쉬었는지 적는다 */
export function Starts({ list, big, on }: { list: OutingCell[]; big?: boolean; on?: (x: OutingCell) => boolean }) {
  return (
    <span className={big ? "starts big" : "starts"}>
      {list.map((x, i) => {
        const rest = i ? gap(x.date, list[i - 1].date) - 1 : 0;
        return <Fragment key={i}>{i > 0 && <span className="gap">{rest > 0 ? <><b>{rest}일</b> 휴식</> : "연투"}</span>}<Cell x={x} dated={big} dim={on && !on(x)} /></Fragment>;
      })}
    </span>
  );
}
/** 불펜의 최근 등판 하나하나 (상세 화면) */
export const Outings = ({ list }: { list: OutingCell[] }) => <span className="outings">{list.map((x, i) => <Cell key={i} x={x} dated />)}</span>;

/** 불펜 달력. 하루가 한 칸이고, 던진 날은 이닝과 투구 수를 적는다 */
export function Calendar({ list, days, big, on }: { list: OutingCell[]; days: string[]; big?: boolean; on?: (x: OutingCell) => boolean }) {
  const used = list.filter((x) => days.includes(x.date)), last = list[list.length - 1];
  if (!used.length) return <span className="calendar none">최근 {days.length}일 등판 없음. 마지막은 {day(last.date)} {innings(last.outs)}이닝 {last.np}구</span>;
  return (
    <span className={big ? "calendar big" : "calendar"} role="img" aria-label={`최근 ${days.length}일 등판: ${used.map((x) => `${day(x.date)} ${innings(x.outs)}이닝 ${x.np}구 ${runs(x.r)}`).join(", ")}`}>
      {days.map((d) => {
        const x = used.filter((y) => y.date === d), one = x[0], date = new Date(d).getUTCDay();
        return (
          <span key={d}>
            <small>{big ? day(d) : "일월화수목금토"[date]}</small>
            {one ? <i className={`${TONE[`${Math.min(...x.map(toneOf)) as 1}`]}${on && !x.some(on) ? " past" : ""}`} title={`${day(d)} ${one.opp}전 ${runs(x.reduce((a, y) => a + y.r, 0))}`}><b>{innings(x.reduce((a, y) => a + y.outs, 0))}{big && <em>이닝</em>}</b><span className="sub">{x.reduce((a, y) => a + y.np, 0)}<em>구</em></span></i> : <i />}
          </span>
        );
      })}
    </span>
  );
}

const COLORS: Record<Role, [string, string][]> = {
  선발: [["good", "6이닝 3자책 이하, 5이닝 무실점"], ["", "보통"], ["bad", "4실점 이상, 4이닝 미만"], ["worst", "크게 무너짐"]],
  불펜: [["good", "무실점"], ["bad", "1실점"], ["worst", "2실점 이상"]],
};
/** 투수 칸의 색 설명 */
export const ColorKey = ({ role, note }: { role: Role; note?: string }) => <ul className="colors" aria-label="칸 색 설명">{COLORS[role].map(([c, t]) => <li key={t}><i className={`swatch ${c}`} />{t}</li>)}{note && <li>{note}</li>}</ul>;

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
export const Logo = ({ team }: { team: string }) => <img className="logo" src={`/logos/${CODE[team]}.webp`} alt={team} width={24} height={24} />;
