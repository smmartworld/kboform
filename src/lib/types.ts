/** 화면에 나오는 팀 순서. 삼성·두산은 고정, 나머지는 지난 정규시즌(2026) 순위 */
export const TEAMS = ["삼성", "두산", "KT", "KIA", "LG", "SSG", "롯데", "NC", "한화", "키움"] as const;
export const CODE: Record<string, string> = {
  삼성: "SS", LG: "LG", KT: "KT", KIA: "HT", 두산: "OB", 한화: "HH", NC: "NC", 롯데: "LT", SSG: "SK", 키움: "WO",
};
export const TEAM_OF: Record<string, string> = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [v, k]));

/** 저장되는 타석 한 줄. [이닝, 초(0)/말(1), 타자, 투수, 결과, 주자(1·2·4루 비트), 아웃, 투구 수, 구속, 구종] */
export type PaRow = [number, 0 | 1, string, string, string, number, number, number, string?, string?];
/** 경기 기록 한 줄. [초(0)/말(1), 타자, 타수, 득점, 안타, 홈런, 타점, 도루] */
export type BoxRow = [0 | 1, string, number, number, number, number, number, number];
/** 투수 기록 한 줄, 등판 순서대로. [원정(0)/홈(1) 투수, 이름, 아웃 수, 상대 타자, 투구 수, 실점, 자책, 승·패·세·홀] */
export type PitRow = [0 | 1, string, number, number, number, number, number, string?];
export interface Game { state: "종료" | "진행"; away: string; home: string; pa: PaRow[]; box: BoxRow[]; pit?: PitRow[] }
export type Day = Record<string, Game>;
/** 치는 손. S는 양타, null은 KBO에도 없는 경우 */
export type Bat = "L" | "R" | "S";
export interface Player { name: string; no: number | null; pos: string; teams: Record<string, string[]>; bat?: Bat | null }

export type Kind = "1B" | "2B" | "3B" | "HR" | "BB" | "IBB" | "HBP" | "K" | "OUT" | "SF" | "SH" | "ROE" | "INT";
export type Cell = Kind | "GB" | "FB" | "LD" | "DP";
export interface Streak { text: string; good: boolean }
/** 던지는 손. U는 언더·사이드암 (우투에 포함해서 계산) */
export type Hand = "L" | "R" | "U";
export interface Pitcher { id: string; hand: Hand | null }
/** 앞으로의 경기와 방금 끝난 경기. 선발과 라인업은 [원정, 홈] */
export interface Fixture { id: string; away: string; home: string; time: string; state: "예정" | "진행" | "종료" | "취소"; sp: [string, string]; lineup: [string[] | null, string[] | null]; pre?: boolean }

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
  recent: Line; week: Line; series: Line; strip: Cell[]; lately: string[]; streaks: Streak[]; order: number | null; from: string; last: string; form: Form | null; pa: number;
}
export interface Index { /** 타선 파일이 있는 날짜 */ lineups: string[]; /** 리그 전체 투수로 맞춘 FIP 상수 */ fip: number; season: number; since: string; through: string; weekFrom: string; series: Record<string, { opp: string; from: string; to: string }>; players: Summary[] }
export interface Detail { pas: Pa[]; before: Line; curve: [string, number][]; notes: string[]; vsL: Line; vsR: Line }

/** 경기 화면. 모든 값은 그 경기 전날까지의 기록으로 계산한다 */
export interface Batter { id: string | null; name: string; strip: Cell[]; lately: string[]; streaks: Streak[]; ops: number | null; form: Form | null; hit: { pa: number; game: number } | null; hand: Line | null; sp: Line | null }
export interface Side { team: string; confirmed: boolean; batters: Batter[]; recent: Line; hand: Line; against: ({ name: string; hand: Hand | null; id: string | null } & Partial<ArmForm>) | null; /** 이 팀의 불펜 */ pen?: Pen }
/** 그 경기 전까지 본 불펜. last는 직전 이레의 등판 [날짜, 투구 수, 아웃, 실점] */
export interface PenArm { id: string; name: string; era: number | null; s: number; h: number; last: [string, number, number, number][] }
/** closer는 마무리의 id. 있으면 arms의 맨 끝에 온다 */
export interface Pen { era: number | null; arms: PenArm[]; closer?: string }
/** 그 경기 전날까지 본 투수의 폼과 최근 등판 다섯 번 */
export interface ArmForm { form: Form | null; streaks: Streak[]; outings: OutingCell[] }
export interface Match { id: string; time: string; state: Fixture["state"]; pre?: boolean; sides: [Side, Side] }
/** lineups/<날짜>.json. 하루치 경기의 양 팀 타선과 상대 선발 */
export type DayLineups = Match[];
/** now.json. 라인업과 선발이 아직 없는 먼 경기에 쓰는, 기준일 현재의 팀별 직전 타선과 투수 폼 */
export interface Now { date: string; teams: Record<string, { batters: Batter[]; recent: Line; pen: Pen }>; arms: Record<string, ArmForm & { hand: Hand | null }> }

/** 투수 화면 */
export type Role = "선발" | "불펜";
export interface Outing {
  date: string; game: string; opp: string; home: boolean; sp: boolean; outs: number; np: number; r: number; er: number; dec?: string;
  /** 상대한 타석 결과. 오래된 순 */
  kinds: Kind[];
}
/** 화면에 띠로 보여주는 등판 한 칸 */
export type OutingCell = Omit<Outing, "kinds" | "game"> & { k: number };
export interface PitchLine { g: number; gs: number; outs: number; r: number; er: number; np: number; w: number; l: number; s: number; h: number; vs: Line; era: number | null; fip: number | null; walks: number; whip: number | null }
export interface PitcherSummary {
  id: string; name: string; hand: Hand | null; team: string; role: Role; season: PitchLine; recent: PitchLine; week: PitchLine; series: PitchLine;
  outings: OutingCell[]; streaks: Streak[]; form: Form | null; last: string;
}
export interface PitcherIndex { missing: number; players: PitcherSummary[] }
/** 상대한 타자의 타석. 오래된 순 */
export interface Faced { inn: number; batter: string; bat: "L" | "R" | null; text: string; bases: number; outs: number; pitches: number }
export interface PitcherDetail { log: { game: string; pas: Faced[] }[]; vsL: Line; vsR: Line; unknown: number; notes: string[] }
