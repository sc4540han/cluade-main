# 한국 도로 자율주행 시뮬레이터

실제 지도로 만든 아홉 곳(강남역, 광화문, 해운대, 대전, 대구, 광주, 인천, 강릉, 제주)과 서울에서 여섯 도시로 가는 고속도로를 신경망 자율주행차가 스스로 달리는 3D 웹 시뮬레이터입니다. `road/index.html`을 브라우저로 열면 실행됩니다. 화면 속 시뮬레이션이며 실제 차를 움직이지 않습니다.

## 누가 무엇을 하나

- 신경망(입력 26, 은닉 24, 출력 2): 핸들과 페달. 차로 지키기, 속도, 정지선에 서기, 앞차 간격, 뛰어드는 사람 앞에서 멈추기
- 규칙: 길찾기, 어디 앞에서 서야 하는지(신호, 횡단보도, 양보), 차로를 바꿀 때, 다른 차와 보행자의 움직임

## 파일

- `js/core.js`: 도로망, 길찾기, 차가 따라갈 길 만들기, 충돌 검사
- `js/brain.js`: 신경망과 진화 전략 학습기(웹 워커)
- `js/sim.js`: 신호, 다른 차·버스·오토바이, 보행자, 신경망 차
- `js/city.js`: 도로, 건물, 노면 표시, 신호등, 표지판, 간판, 가로수. `js/view.js`: 네 화면과 움직이는 것들. `js/app.js`: 조작과 계기
- `js/kit.js`, `js/ragdoll.js`: 자율주차 시뮬레이터에서 가져와 고친 것. 차량 등 모델은 `../assets/`를 함께 쓴다
- `assets/map-*.js`: 지도, `assets/brain.js`: 학습본과 시험 결과

- `js/highway.js`, `js/hwview.js`: 고속도로의 차로·교통·규칙과 풍경. 고속도로는 별도 신경망(`assets/brain-hw.js`)이 운전한다
- `assets/hw-*.js`: 노선, `assets/korea.js`: 전국 지형 그림

## 다시 만들기

```
pip install pyarrow shapely eclipse-sumo
python3 tools/fetch-map.py /tmp/map                          # Overture에서 세 구역 받기
python3 tools/to-sumo.py /tmp/map /tmp/net gangnam           # 차로 단위 도로망
python3 tools/build-map.py /tmp/map /tmp/net gangnam assets  # 페이지용 지도
node tools/pretrain.js 20                                    # 학습(분) → tools/brain.json
node tools/bench.js && node tools/pack-brain.js              # 도로 시험 → assets/brain.js
python3 tools/fetch-highway.py /tmp/hw.json && python3 tools/build-highway.py /tmp/hw.json /tmp/tiles assets  # 고속도로 노선
node tools/pretrain-hw.js 15 && node tools/bench-hw.js 3     # 고속도로 신경망과 시험
node test/run.js                                             # 테스트 (test/ui.js, test/journey.js는 브라우저로)
```

차로 수, 신호 순서와 시간, 자료에 없는 건물 높이 등은 추정값입니다. 무엇이 추정인지는 페이지 아래쪽과 `tools/areas.py`, `tools/build-map.py`에 적혀 있습니다. 지도 자료의 출처와 라이선스는 `../assets/CREDITS.md`에 있습니다.
