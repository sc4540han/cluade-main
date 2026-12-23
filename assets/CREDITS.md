# 자산 출처

| 파일 | 원본 | 저작자 | 라이선스 | 바꾼 점 |
|---|---|---|---|---|
| cars.js | [digital-car-3d, G05](https://github.com/bmwcarit/digital-car-3d) | BMW Car IT | CC BY 4.0 | 엠블럼 제외, 전장 4.4 m로 축소, 면 수 축소, 재질 교체 |
| cars.js | [Generic passenger car pack](https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5) (사본: [Idle-Car-Empire](https://github.com/zazochannel-art/Idle-Car-Empire)) | Comrade1280 | CC BY 4.0 | 5개 차종 사용, 크기 조정, 도장면을 분리해 색 변경 |
| cars.js | [Covered Car](https://polyhaven.com/a/covered_car) | Poly Haven | CC0 | 형식 변환 |
| person.js | [MakeHuman 기본 몸](https://github.com/makehumancommunity/makehuman) | MakeHuman 팀 | CC0 | 뼈 163개를 18개로 합침, 옷 본을 부풀려 옷과 신발 제작 |
| box.js | [Cardboard Box 01](https://polyhaven.com/a/cardboard_box_01) | Poly Haven | CC0 | 텍스처 축소 |
| props.js | [Korean Fire Extinguisher 01](https://polyhaven.com/a/korean_fire_extinguisher_01), [Security Camera 01](https://polyhaven.com/a/security_camera_01) | Poly Haven | CC0 | 면 수와 텍스처 축소 |
| textures.js | [Concrete Floor Worn 001](https://polyhaven.com/a/concrete_floor_worn_001), [Concrete Wall 008](https://polyhaven.com/a/concrete_wall_008), [Skylit Garage](https://polyhaven.com/a/skylit_garage) | Poly Haven | CC0 | 크기 축소, 색 보정 |
| trees.js | [ez-tree](https://github.com/dgreenheck/ez-tree) 1.1.0 | Daniel Greenheck | MIT | 나무 3그루를 생성해 압축, 잎 그림 포함 (`tools/build-trees.mjs`) |
| font.js | [Pretendard](https://github.com/orioncactus/pretendard) | 길형진 | SIL OFL 1.1 | 쓰는 글자만 추림 |

아이콘은 [Lucide](https://lucide.dev)(ISC)입니다. BMW는 BMW AG의 상표이며 이 프로젝트는 BMW와 관련이 없습니다.
`js/three.bundle.js`는 [three.js](https://threejs.org) r160(MIT)과 GLTFLoader를 묶은 파일입니다. 차량은 `tools/build-cars.py`(Blender 5.3, `pip install bpy`)로 만듭니다.

## 한국 도로 자율주행 (`road/`)

| 파일 | 원본 | 저작자 | 라이선스 | 바꾼 점 |
|---|---|---|---|---|
| road/assets/map-*.js | [Overture Maps](https://overturemaps.org) 2026-12-16.0 (교통, 건물, 시설, 토지) | © OpenStreetMap contributors, Overture Maps Foundation | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | 세 구역만 잘라 단순화. 차로, 신호, 횡단보도, 빠진 건물 높이는 추정해 더함. 이 파일들도 ODbL로 배포 |
| road/assets/hw-*.js | Overture Maps 2026-12-16.0 (교통), [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | © OpenStreetMap contributors, Overture Maps Foundation; Tilezen/Mapzen (SRTM 등 공개 고도 자료) | ODbL 1.0; Terrain Tiles 출처 표시 | 한 노선만 골라 20 m 간격으로 다시 찍음. 지형은 100 m마다 단면으로 줄임. 차로 수는 추정 |
| road/assets/korea.js | Terrain Tiles | Tilezen/Mapzen | 출처 표시 | 고도로 음영 그림을 만듦 |
| road/assets/kr/* | Overture Maps 2026-12-16.0 (교통, 건물, 시설, 토지, 물, 행정구역. 건물에는 동아시아 건물 윤곽 자료 [Zenodo 8174931](https://doi.org/10.5281/zenodo.8174931)이 섞여 있음), Terrain Tiles | © OpenStreetMap contributors, Overture Maps Foundation; Tilezen/Mapzen | ODbL 1.0; Terrain Tiles 출처 표시 | 남한만 잘라 단순화하고 10 km 칸으로 나눔. 엇갈리는 길의 높이, 신호 자리 일부는 추정. 이 파일들도 ODbL로 배포 |
| road/assets/font.js | [Pretendard](https://github.com/orioncactus/pretendard) 1.3.9 | 길형진 | SIL OFL 1.1 | 쓰는 글자만 추림 |
| hub/assets/place.js, *.jpg | 직접 제작 | 저장소 | 저장소와 같음 | Blender 5.3 스크립트(hub/blender)로 만들고 Cycles로 빛을 구움. 차와 사람은 위 표의 assets/를 씀 |
| hub/assets/font.js | Pretendard 1.3.9 | 길형진 | SIL OFL 1.1 | 쓰는 글자만 추림 |

차로 단위 도로망은 [Eclipse SUMO](https://eclipse.dev/sumo/) 1.29.0의 netconvert(EPL 2.0)로 만들었으며, 도구 자체는 저장소에 넣지 않았습니다. 차량, 보행자, 나무, 재질은 위 표의 `assets/`를 함께 씁니다.
