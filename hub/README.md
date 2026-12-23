# 자율주행 전용 주차장

사람이 들어가지 않는, 딥러닝 자율주행차만 드나드는 주차장입니다. `hub/index.html`을 브라우저로 열면 실행됩니다.

- 땅 60×40m, 칸 2.5×5.0m 108개. 사람이 모는 배치(통로 6m)로 같은 땅을 채우면 72대입니다 (`js/core.js`의 `makeLayout`으로 계산).
- 일방통행 순환로, 모퉁이 반경 6m(아래쪽 5m쯤, 칸과 정차 자리로 드나들 때 4.2m까지), 원통형 기둥 10개, 승하차 구역은 건물 밖.
- 칸에는 모두 후진으로 들어가 앞으로 나옵니다. 앞으로 꺾어 들어가려면 통로가 8m 넘게 필요하지만 이렇게 하면 5m로 충분합니다.

| 파일 | 하는 일 |
|---|---|
| `js/lot.js` | 칸, 기둥, 벽의 자리와 차가 다니는 길 |
| `js/fleet.js` | 운행: 자리 고르기, 예약, 부르기, 앞차 비켜 주기, 접촉 검사 |
| `assets/brain.js` | 이 주차장에서 더 훈련한 신경망 (`tools/train.js`) |
| `js/view.js` | 3D 화면 (three.js) |
| `blender/build.py` | 건물, 바닥, 라운지, 거리, 나무를 치수대로 만드는 블렌더 스크립트 |
| `blender/bake.py` | Cycles로 빛을 구워 텍스처로 저장 |
| `blender/still.py` | 장면 사진 렌더. 차와 사람의 자리는 `tools/frames.js`가 실제 운행에서 뽑는다 |

시험:

```
node hub/test/geom.js            # 모든 길이 벽, 기둥, 세운 차와 닿지 않는가 (최소 여유 22cm)
node hub/test/run.js 240 1       # 4시간 운행 (분, seed)
node hub/test/rush.js 120 1      # 마구 부르고 보낼 때
```

다시 만들기 (`pip install bpy` 5.3):

```
python hub/blender/build.py <작업 폴더> <글꼴.otf>
python hub/blender/bake.py <작업 폴더>/hub.blend <작업 폴더>/out <mesh|env|pano|floor|ground|roof|shell> [샘플]
python hub/tools/pack.py <작업 폴더>/out hub/assets
```

실제 차나 주차장에서 시험한 것이 아닌 시뮬레이션입니다. 위치 오차는 몇 cm 크기의 흔들림으로 흉내 냈습니다.
