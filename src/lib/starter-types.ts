/** 선발 쪽 데이터. public/data/starter/ 의 파일 모양과 같다 */
export interface StartLine { sp?: string; pid?: string; ip?: string; np?: number; tbf?: number; h?: number; bb?: number; er?: number; k?: number; hr?: number; set?: "local" | "admin" }
export interface SGame {
  id: string; date: string; no: number; time: string; venue: string; away: string; home: string;
  status: "예정" | "진행" | "종료" | "취소" | "노게임"; as: number | null; hs: number | null; a: StartLine; h: StartLine; assumed?: boolean; pre?: boolean;
}
export type ChangeType = "선발 지정" | "휴식/말소" | "로테이션 제외" | "우천취소" | "노게임";
export interface Change { team: string; type: ChangeType; player?: string; date?: string; /** 이 기기에서만 해보는 가정 */ local?: boolean }
export interface Ranked { name: string; p: number; rest: number | null; missed: number | null; off?: number; /** 고른 근거를 따로 적을 때 */ note?: string }
/** 개막 직후 시범경기로 추정한 선발. name이 null이면 시범경기에서 길게 던지지 않은 투수 */
export interface OpeningGuess { pick: string | null; ranked: { name: string | null; p: number; rest?: number; date?: string; outs?: number }[] }
export interface Opening { pids: Record<string, string>; games: Record<string, OpeningGuess> }
export interface Accuracy {
  season: number; method: string; from?: string;
  byHorizon: Record<string, { n: number; top1: number; top3: number; old: number }>;
  bins: { lo: number; hi: number; n: number; p: number; hit: number }[];
  log: { date: string; team: string; opp: string; pick: string | null; p: number; actual: string }[];
}
export interface SeasonFile { season: number; games: SGame[]; pre: SGame[]; off: Record<string, Record<string, string>>; accuracy: Accuracy | null; rosterDate: string | null; changes: Change[]; /** 체험 화면의 기준일 */ today?: string; opening?: Record<string, Opening>; openingAccuracy?: { bySlot: number[]; sure: number; teams: number } }
export interface StarterIndex { seasons: number[]; weights: number[]; updatedAt: string }
