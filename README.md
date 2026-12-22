# 크보폼체크

KBO 타자의 최근 20타석과 투수의 최근 등판 성적, 평소 대비 지금 폼을 보는 사이트입니다. https://kboform.vercel.app

## 구조

| 위치 | 내용 |
|---|---|
| `data/<시즌>/days/*.json` | 하루 단위 타석과 투수 기록 원본. 지우지 않고 계속 쌓습니다 |
| `data/2026/official.json` | 2026시즌 공식 누적 성적. 있으면 계산값 대신 씁니다 |
| `data/players.json` | 선수 ID, 등번호, 포지션, 시즌별 소속팀 |
| `data/pitchers.json` | 투수별 던지는 손 (L 좌투, R 우투, U 언더) |
| `data/fixtures.json` | 오늘부터 이틀 뒤까지의 예고 선발과 확정 라인업 |
| `scripts/collect.ts` | KBO 홈페이지에서 경기, 타석, 선발, 라인업 수집. 구속·구종은 네이버에서 받아지면 덧붙임 |
| `scripts/build-data.ts` | 원본으로 화면용 `public/data` 생성 (dev·build 때 자동 실행) |
| `scripts/build-pitchers.ts` | 투수 화면용 데이터. `build-data.ts`가 부릅니다 |
| `src/lib/stats.ts` | 결과 분류, 타율·출루율·장타율, 폼 판정 |
| `src/lib/hit.ts` | 안타 확률 (시즌 안타 비율 + 상대 선발) |
| `src/lib/pitch.ts` | 투수 성적(FIP 포함), 등판 칸 색, 투수 폼, 이어지는 흐름, 휴식과 연투 |
| `src/lib/relay.ts` | 문자중계와 투수 기록표 해석 |
| `src/app` | 화면 |

2026년 타석은 개막(3월 28일)부터 있습니다. 5월 17일까지는 KBO 중계, 그 뒤는 옛 저장소 기록에서 복원한 데이터입니다.

## 실행

Node.js 22.18 이상이 필요합니다.

```
npm install
npm run dev        # http://localhost:3000
npm test
npm run collect    # 최근 경기 수집
npm run collect -- 2026-03-28 2026-05-17   # 기간 지정
npm run collect -- --pitchers   # 지난 경기의 투수 기록과 타자의 치는 손 채우기
```

`main`에 push하면 Vercel이 자동 배포합니다. 시즌 중에는 봇이 데이터를 계속 커밋하므로, 고치기 전에 `git pull`부터 하세요.

이전 버전은 `backup/v1` 브랜치에 있습니다.
