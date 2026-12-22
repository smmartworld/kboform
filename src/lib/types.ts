export const TEAMS = ["삼성", "LG", "KT", "KIA", "두산", "한화", "NC", "롯데", "SSG", "키움"] as const;
export const CODE: Record<string, string> = {
  삼성: "SS", LG: "LG", KT: "KT", KIA: "HT", 두산: "OB", 한화: "HH", NC: "NC", 롯데: "LT", SSG: "SK", 키움: "WO",
};
export const TEAM_OF: Record<string, string> = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [v, k]));

/** 저장되는 타석 한 줄. [이닝, 초(0)/말(1), 타자, 투수, 결과, 주자(1·2·4루 비트), 아웃, 투구 수, 구속, 구종] */
export type PaRow = [number, 0 | 1, string, string, string, number, number, number, string?, string?];
/** 경기 기록 한 줄. [초(0)/말(1), 타자, 타수, 득점, 안타, 홈런, 타점, 도루] */
export type BoxRow = [0 | 1, string, number, number, number, number, number, number];
export interface Game { state: "종료" | "진행"; away: string; home: string; pa: PaRow[]; box: BoxRow[] }
export type Day = Record<string, Game>;
export interface Player { name: string; no: number | null; pos: string; teams: Record<string, string[]> }

export type Kind = "1B" | "2B" | "3B" | "HR" | "BB" | "IBB" | "HBP" | "K" | "OUT" | "SF" | "SH" | "ROE" | "INT";
/** 화면으로 보내는 타석 */
export interface Pa {
  date: string; game: string; opp: string; home: boolean; inn: number; pitcher: string; kind: Kind; text: string;
  bases: number; outs: number; pitches: number; speed?: string; type?: string;
}
export interface Line { pa: number; ab: number; h: number; hr: number; bb: number; k: number; avg: number | null; obp: number | null; slg: number | null; ops: number | null }
export interface Season { avg: number | null; obp: number | null; slg: number | null; ops: number | null; h: number; hr: number; rbi: number }
export interface Form { pct: number; label: string; tone: -2 | -1 | 0 | 1 | 2 }
export interface Summary {
  id: string; name: string; no: number | null; pos: string; team: string; season: Season;
  recent: Line; strip: Kind[]; from: string; last: string; form: Form | null; pa: number;
}
export interface Index { season: number; since: string; through: string; players: Summary[] }
export interface Detail { pas: Pa[]; last50: Line; before: Line; curve: [string, number][]; notes: string[] }
