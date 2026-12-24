# 전국 조각 만들기

`NATION_DIR`에 원자료를 받아 `assets/kr`의 조각을 만든다. 순서대로 실행한다(`all/` 폴더를 먼저 만든다).

1. 받기: `fetch.py border`, `fetch.py roads`, `fetch-buildings-list.py`, `fetch-buildings.py`, `fetch-points.py infra|use|water`, `fetch-stations.py infra`, `fetch-names.py`, `fetch-dem.py`, `../fetch-highway.py`(나들목 문구, `map/korea-hw.json`)
2. 만들기: `1-split.py` → `2-graph.py` → `3-tiles.py <폴더>` → `4-places.py <폴더>` → `5-pack.py <폴더> assets/kr` → `6-map.py`

자료: Overture Maps 2026-12-16.0 (ODbL), Terrain Tiles. 휴전선 이북과 일본은 국경 다각형으로 뺀다.
