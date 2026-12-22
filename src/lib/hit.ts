/**
 * 안타 확률. 시즌 안타 비율과 상대 선발의 피안타 비율을 표본 크기에 맞게 리그 평균 쪽으로 당긴 뒤 합친다.
 * 계수는 2026년 5~10월 기록에 맞춘 로지스틱 회귀. 5~7월로 맞춰 8~10월에 확인했을 때
 * 최근 5·10·20타석 성적을 더해도 나아지지 않아서 넣지 않았다.
 */
export interface Count { h: number; pa: number }
const LEAGUE = 0.234, BATTER = 400, PITCHER = 600;
const logit = (p: number) => Math.log(p / (1 - p)), inv = (x: number) => 1 / (1 + Math.exp(-x));

export function hitChance(batter: Count, pitcher: Count, league: Count, order: number) {
  const lg = (league.h + LEAGUE * 5000) / (league.pa + 5000);
  const dev = (c: Count, k: number) => logit((c.h + k * lg) / (c.pa + k)) - logit(lg);
  const b = dev(batter, BATTER), p = dev(pitcher, PITCHER);
  return { pa: inv(-1.1887 + 1.374 * b + 1.4572 * p), game: inv(0.8606 + 2.0037 * b + 1.3299 * p - 0.0877 * order) };
}
