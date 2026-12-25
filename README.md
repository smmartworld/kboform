# 크보폼체크

KBO 10개 팀의 선발 로테이션과 예측, 타자의 최근 20타석, 투수의 최근 등판과 폼을 한곳에서 보는 사이트입니다. https://kboform.vercel.app

예전 '선발누구'(smmartworld/kbostarter)를 합쳤습니다. 화면은 경기(매치 프리뷰·타선 자세히), 타자, 투수, 로테이션(적중률 포함) 네 개입니다.

## 구조

| 위치 | 내용 |
|---|---|
| `data/<시즌>/days/*.json` | 하루 단위 타석과 투수 기록 원본. 지우지 않고 계속 쌓습니다 |
| `data/2026/official.json` | 2026시즌 공식 누적 성적. 있으면 계산값 대신 씁니다 |
| `data/players.json` | 선수 ID, 등번호, 포지션, 시즌별 소속팀 |
| `data/pitchers.json` | 투수별 던지는 손 (L 좌투, R 우투, U 언더) |
| `data/<시즌>/pre/*.json` | 시범경기 타석. 정규시즌 기록과 섞지 않습니다 |
| `data/starter/` | 선발 쪽 원본. 일정·선발(`games_*.csv`), 시범경기(`preseason_*.csv`), 1군 명단, 직접 등록한 변동, 학습된 가중치 |
| `data/fixtures.json` | 오늘부터 이틀 뒤까지의 예고 선발과 확정 라인업 |
| `scripts/collect.ts` | KBO 홈페이지에서 경기, 타석, 선발, 라인업 수집. 구속·구종은 네이버에서 받아지면 덧붙임 |
| `scripts/build-data.ts` | 원본으로 화면용 `public/data` 생성 (dev·build 때 자동 실행) |
| `scripts/build-pitchers.ts` | 투수 화면용 데이터. `build-data.ts`가 부릅니다 |
| `collector/` | 일정·선발·등록 명단 수집 (Python) |
| `scripts/starter/` | 선발 화면용 데이터, 학습, 적중률 평가 |
| `src/lib/engine.js` | 선발 예측 엔진. 선발누구의 것을 그대로 옮겼습니다 |
| `src/lib/book.ts` | 선발 기록·WAR 추정·로테이션 순번 판정 |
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
npm run collect -- --pre 2027-03-10 2027-03-18   # 시범경기만 채우기
python collector/games.py          # 일정·선발 수집 (2~4월에는 시범경기도)
npm run collect -- --pitchers   # 지난 경기의 투수 기록과 타자의 치는 손 채우기
```

`main`에 push하면 Vercel이 자동 배포합니다. 시즌 중에는 봇이 데이터를 계속 커밋하므로, 고치기 전에 `git pull`부터 하세요.

이전 버전은 `backup/v1` 브랜치에 있습니다.

## 선발 변동 직접 등록하기

말소나 부상처럼 KBO 데이터에 아직 없는 소식은 Actions의 [선발 변동 등록](../../actions/workflows/change.yml)에서 **Run workflow**를 눌러 입력합니다.

## 자동 갱신

`데이터 갱신`이 일정·선발, 1군 명단, 타석을 따로따로 받습니다. 하나가 막혀도 나머지는 저장되고, 막힌 것은 실행 기록에 실패로 남습니다. 비시즌에는 하루 한 번 다음 시즌 일정만 새로 받습니다.

## 새 시즌이 끝나면

```
node scripts/starter/evaluate.mjs 2027   # 적중률 확인
node scripts/starter/train.mjs 2027      # 새 시즌으로 다시 학습
node scripts/starter/opening.mjs 2027    # 개막 5경기 추정을 다시 학습 (자료는 data/starter/opening_train.json)
```

비시즌에 시즌 중 화면을 보려면 주소 뒤에 `#trial`을 붙입니다.
