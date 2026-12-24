import type { Change, Ranked, SGame, StartLine } from "./starter-types.ts";
export const OTHER: string;
export function dayNum(iso: string): number;
export function isoDay(n: number): string;
export function baseName(name: string): string;
export interface TeamGame { id: string; day: number; date: string; no: number; status: SGame["status"]; opp: string; home: boolean; sp: string | null; line: StartLine }
export function teamGames(games: SGame[], team: string): TeamGame[];
export function startsOf(list: TeamGame[]): { day: number; sp: string }[];
export function applyChanges(games: SGame[], changes: Change[]): SGame[];
export function forecast(games: SGame[], team: string, opt: { off?: Record<string, string>; changes?: Change[]; weights: number[]; today: string; count?: number; sims?: number }): Record<string, { fixed: string | null; pick: string | null; ranked: Ranked[] } | null | undefined>;
