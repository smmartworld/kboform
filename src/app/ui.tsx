import type { Form, Kind } from "@/lib/types";
import { CODE } from "@/lib/types";

export const rate = (v: number | null) => (v === null ? "-" : v.toFixed(3).replace(/^0/, ""));
export const pct = (x: number, n: number) => (n ? `${Math.round((x / n) * 100)}%` : "-");
export const day = (d: string) => `${+d.slice(5, 7)}.${+d.slice(8)}`;

/** 칸에 쓰는 글자, 색 분류, 읽어주는 이름 */
export const MARK: Record<Kind, [string, string, string]> = {
  HR: ["홈", "hr", "홈런"], "3B": ["3", "xb", "3루타"], "2B": ["2", "xb", "2루타"], "1B": ["안", "hit", "단타"],
  BB: ["볼", "walk", "볼넷"], IBB: ["고", "walk", "고의4구"], HBP: ["사", "walk", "몸에 맞는 공"],
  K: ["삼", "k", "삼진"], OUT: ["", "out", "범타"], SF: ["희", "out", "희생플라이"], SH: ["희", "out", "희생번트"], ROE: ["실", "out", "실책 출루"], INT: ["방", "out", "방해 출루"],
};

export function Strip({ kinds, big }: { kinds: Kind[]; big?: boolean }) {
  return (
    <span className={big ? "strip big" : "strip"} role="img" aria-label={`오래된 순서로 ${kinds.map((k) => MARK[k][2]).join(", ")}`}>
      {kinds.map((k, i) => <i key={i} className={MARK[k][1]}>{MARK[k][0]}</i>)}
    </span>
  );
}

export function FormTag({ form }: { form: Form | null }) {
  if (!form) return <span className="form none">기록 부족</span>;
  return <span className={`form t${form.tone}`}>{form.label}</span>;
}

// eslint-disable-next-line @next/next/no-img-element
export const Logo = ({ team }: { team: string }) => <img className="logo" src={`/logos/${CODE[team]}.png`} alt={team} width={24} height={24} />;
