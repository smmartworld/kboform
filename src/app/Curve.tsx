"use client";

import { useEffect, useRef, useState } from "react";
import { day, rate } from "./ui";

/** 경기마다 '그때의 최근 20타석 OPS'를 이은 선. 점선은 시즌 OPS. */
export default function Curve({ points, base }: { points: [string, number][]; base: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const ob = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ob.observe(box.current!);
    return () => ob.disconnect();
  }, []);
  const H = 190, L = 34, R = 10, T = 14, B = 24;
  const max = Math.max(1.2, Math.ceil(Math.max(...points.map((p) => p[1])) * 5) / 5);
  const t0 = Date.parse(points[0][0]), t1 = Date.parse(points.at(-1)![0]);
  const x = (d: string) => L + ((Date.parse(d) - t0) / (t1 - t0 || 1)) * (w - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const months: string[] = [];
  for (const [d] of points) if (!months.includes(d.slice(0, 7))) months.push(d.slice(0, 7));
  const i = at ?? points.length - 1, [d, v] = points[i];
  const move = (cx: number) => {
    const px = cx - box.current!.getBoundingClientRect().left;
    let best = 0;
    points.forEach((p, k) => { if (Math.abs(x(p[0]) - px) < Math.abs(x(points[best][0]) - px)) best = k; });
    setAt(best);
  };
  return (
    <figure className="curve">
      <figcaption>
        <span>최근 20타석 OPS 흐름</span>
        <b>{day(d)} 기준 {rate(v)}</b>
      </figcaption>
      <div ref={box} style={{ height: H }} onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setAt(null)}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label={`20타석 OPS가 ${day(points[0][0])} ${rate(points[0][1])}에서 ${day(points.at(-1)![0])} ${rate(points.at(-1)![1])}까지 움직인 그래프. 시즌 OPS는 ${rate(base)}`}>
            {[0, 0.5, 1, 1.5, 2].filter((g) => g <= max).map((g) => <g key={g}><line className="grid" x1={L} x2={w - R} y1={y(g)} y2={y(g)} /><text x={L - 6} y={y(g) + 4} textAnchor="end">{g ? rate(g) : 0}</text></g>)}
            {months.map((m) => { const first = points.find((p) => p[0].startsWith(m))![0]; return x(first) < w - 24 && <text key={m} x={x(first)} y={H - 6}>{+m.slice(5)}월</text>; })}
            {base !== null && <line className="base" x1={L} x2={w - R} y1={y(base)} y2={y(base)} />}
            <polyline points={points.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ")} />
            {at !== null && <line className="cursor" x1={x(d)} x2={x(d)} y1={T} y2={H - B} />}
            <circle cx={x(d)} cy={y(v)} r={4.5} />
          </svg>
        )}
      </div>
      {base !== null && <p className="fine">점선은 시즌 OPS {rate(base)}예요.</p>}
    </figure>
  );
}
