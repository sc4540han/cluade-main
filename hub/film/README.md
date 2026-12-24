# 홍보 영상 만들기

1. `shoot.js`: 시뮬레이터 화면을 한 장씩 찍는다. `node shoot.js p1 216 seq/p1` (장면, 장수, 폴더). 장면: hook, reveal, p1~p5, see, ai, ai2, end
   - `steady.py`: 앞뒤 장을 움직임에 맞춰 겹쳐 깜박임을 줄인다 (opencv). `flick.py`는 남은 깜박임을 잰다
2. `base.js`, `replay.js`: 신경망을 0세대부터 다시 훈련하며 기록하고, 같은 주차 문제를 세대별로 풀게 한다
3. `music.py`: 음악과 효과음을 합성한다 (numpy, scipy, soundfile)
4. `film.html`, `cut.js`: 글자와 그래픽을 얹어 mp4로 만든다. `node cut.js 0 3888 1 a.mp4`

`film.html`은 옆에 `node_modules/gsap`, `PretendardVariable.woff2`, `seq/`, `img/robot.png`, `plan.json`, `net.json`, `learn.json`이 있어야 한다. 촬영한 그림과 영상은 용량이 커서 저장소에 넣지 않았다.
