import type { PaRow } from "./types.ts";

/**
 * 구속·구종은 KBO 중계에 없어서, 네이버 중계에서 받아지면 마지막 공의 값만 덧붙인다.
 * 여기서 무엇이 실패하든 KBO에서 받은 타석은 그대로다.
 */
interface Opt { type: number; text?: string; speed?: string; stuff?: string; batterRecord?: { name?: string } }
export interface Relay { result?: { textRelayData?: { inn?: number; textRelays?: { homeOrAway?: string; textOptions?: Opt[] }[] } } }

const key = (inn: number, side: number, name: string, text: string) => `${inn}|${side}|${name}|${text.replace(/\s/g, "")}`;

/** 한 이닝 응답 → [타석 열쇠, 구속, 구종] */
export function pitches(relay: Relay, inn: number): [string, string, string][] {
  const out: [string, string, string][] = [];
  for (const r of relay.result?.textRelayData?.textRelays ?? []) {
    let name = "", speed = "", type = "";
    for (const o of r.textOptions ?? []) {
      if (o.type === 8) { name = o.batterRecord?.name ?? ""; speed = ""; type = ""; }
      else if (o.type === 1) { speed = o.speed || speed; type = o.stuff || type; }
      else if ((o.type === 13 || o.type === 23) && name) {
        if (speed && type) out.push([key(inn, r.homeOrAway === "1" ? 1 : 0, name, (o.text ?? "").split(" : ").slice(1).join(" : ")), speed, type]);
        name = "";
      }
    }
  }
  return out;
}

/** 이닝·타자·결과 문장이 모두 같은 타석에만 붙인다. 같은 이닝에 똑같은 결과가 두 번이면 어느 쪽인지 모르므로 건너뛴다. */
export function attach(pa: PaRow[], found: [string, string, string][]): number {
  const map = new Map<string, [string, string] | null>();
  for (const [k, s, t] of found) map.set(k, map.has(k) ? null : [s, t]);
  let n = 0;
  for (const r of pa) {
    const hit = map.get(key(r[0], r[1], r[2], r[4]));
    if (hit) { r[8] = hit[0]; r[9] = hit[1]; n++; }
  }
  return n;
}
