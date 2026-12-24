"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Book } from "@/lib/book";
import type { Change, SeasonFile, StarterIndex } from "@/lib/starter-types";
import type { Index } from "@/lib/types";

export const koreaToday = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
const files = new Map<string, Promise<unknown>>();
/** 한 번 받은 파일은 다시 받지 않는다. 실패한 요청은 다음에 다시 시도한다 */
export function load<T>(path: string): Promise<T> {
  let p = files.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`/data/${path}`).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error(`${path} ${r.status}`))));
    files.set(path, p);
    p.catch(() => files.delete(path));
  }
  return p;
}

export interface StarterState {
  book: Book | null; info: StarterIndex | null; failed: boolean; trial: boolean;
  assume: Change[]; setAssume: (next: Change[]) => void;
}
/** 주소의 날짜가 속한 시즌의 선발 데이터를 읽는다. trial이면 지난 시즌의 어느 날로 되돌린 데이터를 쓴다 */
export function useStarter(index: Index, date: string | undefined, trial: boolean): StarterState {
  const [info, setInfo] = useState<StarterIndex | null>(null);
  const [got, setGot] = useState<{ key: string; file: SeasonFile } | null>(null);
  const [failed, setFailed] = useState(false);
  const year = info && (info.seasons.find((y) => `${y}` === date?.slice(0, 4)) ?? info.seasons[info.seasons.length - 1]);
  const key = trial ? "replay" : year ? `season-${year}` : "";
  const [assumed, setAssumed] = useState<{ key: string; list: Change[] }>({ key: "", list: [] });
  useEffect(() => { load<StarterIndex>("starter/index.json").then(setInfo, () => setFailed(true)); }, []);
  useEffect(() => {
    if (!key) return;
    let live = true;
    load<SeasonFile>(`starter/${key}.json`).then((file) => { if (live) { setGot({ key, file }); setFailed(false); } }, () => live && setFailed(true));
    return () => { live = false; };
  }, [key]);
  const file = got && got.key === key ? got.file : null;
  // 가정은 시즌이나 체험 화면을 바꾸면 버린다
  const assume = useMemo(() => (assumed.key === key ? assumed.list : []), [assumed, key]);
  const book = useMemo(() => (file && info ? new Book(file, assume, info.weights, file.today ?? koreaToday(), file.season === index.season ? index.fip : null) : null), [file, info, assume, index]);
  const setAssume = useCallback((list: Change[]) => setAssumed({ key, list }), [key]);
  return { book, info, failed, trial, assume, setAssume };
}
