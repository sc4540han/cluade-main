# 자율주차 시뮬레이터

자율주행차가 고밀도 주차장에서 스스로 칸을 고르고 주차하는 과정을 보여 주는 3D 웹 시뮬레이터입니다.
`index.html`을 브라우저로 열면 바로 실행됩니다.

- `js/core.js`: 배치 생성, Hybrid A* + Dubins 경로 계획, 라이다, 확장 칼만 필터, 경로 추종, 비상 정지
- `js/brain.js`: 신경망 운전자와 학습기(진화 전략). 웹 워커에서 0세대부터 배우고, 화면에서 난 사고를 훈련 문제로 다시 푼다
- `js/ragdoll.js`: 차에 부딪친 사람의 래그돌 물리와 걷기 동작
- `index.html`: 화면과 조작
- `js/garage.js`: 주차장 맵 (구역 색, 벽 그래픽, 조명, 안내판, 설비)
- `js/scene.js`: 3D 장면 (three.js r160). 등각, 평면, 운전자, 반대 방향 네 화면을 캔버스 하나에 나눠 그린다
- `assets/`: 차량·보행자·재질 (출처와 라이선스는 `assets/CREDITS.md`), `tools/`: 자산 가공 스크립트, `tools/pretrain.js`: `assets/brain.js`에 싣는 학습본 만들기
- `test/run.js`: 엔진과 학습 테스트 (`node test/run.js`, 하나만 실행하려면 `node test/run.js dense`)

『자율주행차량 기술 입문』(행키 샤프리)의 공개된 장 구성을 참고했으며 본문을 인용하지 않았습니다.
