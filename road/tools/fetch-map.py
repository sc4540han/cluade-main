"""Overture Maps(S3 공개 저장소)에서 구역별 원자료를 받는다.  python3 fetch-map.py <출력 폴더>
parquet 끝부분의 통계로 구역에 걸리는 행 묶음만 읽는다."""
import sys, os, json, re, urllib.request, concurrent.futures as cf, time
import pyarrow.parquet as pq, pyarrow as pa, shapely.wkb
B = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'; REL = 'release/2026-12-16.0/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from areas import AREAS as _A
AREAS = {k: v['box'] for k, v in _A.items() if not os.path.exists(f"{sys.argv[1] if len(sys.argv) > 1 else '.'}/{k}-building.json")} # 이미 받은 구역은 건너뛴다
SETS = [('transportation', 'segment'), ('transportation', 'connector'), ('buildings', 'building'), ('base', 'infrastructure'), ('base', 'land_use'), ('base', 'water'), ('base', 'land')]
def get(u, a=None, b=None):
    for k in range(5):
        try:
            r = urllib.request.Request(u, headers={} if a is None else {'Range': f'bytes={a}-{b}'})
            return urllib.request.urlopen(r, timeout=60).read()
        except Exception:
            if k == 4: raise
            time.sleep(1 + k)
class Rng: # Range 요청으로 읽는 파일
    def __init__(s, u, n, tail): s.u, s.n, s.t, s.p, s.closed = u, n, tail, 0, False
    def seek(s, o, w=0): s.p = o if w == 0 else s.p + o if w == 1 else s.n + o; return s.p
    def tell(s): return s.p
    def size(s): return s.n
    def read(s, k=-1):
        k = s.n - s.p if k is None or k < 0 else min(k, s.n - s.p)
        if k <= 0: return b''
        z = s.n - len(s.t); d = s.t[s.p - z:s.p - z + k] if s.p >= z else get(s.u, s.p, s.p + k - 1); s.p += k; return d
    def readable(s): return True
    def seekable(s): return True
    def writable(s): return False
    def flush(s): pass
    def close(s): s.closed = True
def files(t, y):
    out, tok = [], ''
    while True:
        x = get(f'{B}?list-type=2&prefix={REL}theme={t}/type={y}/' + (f'&continuation-token={urllib.request.quote(tok, safe="")}' if tok else '')).decode()
        out += [(k, int(n)) for k, n in re.findall(r'<Key>([^<]+\.parquet)</Key>.*?<Size>(\d+)</Size>', x)]
        m = re.search(r'<NextContinuationToken>([^<]+)', x)
        if not m: return out
        tok = m[1]
def one(a):
    y, k, n = a; u = B + k; t = get(u, max(0, n - 2**20), n - 1); f = pq.ParquetFile(Rng(u, n, t)); md = f.metadata; ix = {md.schema.column(i).path: i for i in range(md.num_columns)}; res = []
    for g in range(md.num_row_groups):
        s = [md.row_group(g).column(ix['bbox.' + c]).statistics for c in ('xmin', 'ymin', 'xmax', 'ymax')]
        hit = [q for q, b in AREAS.items() if s[0].min <= b[2] and s[2].max >= b[0] and s[1].min <= b[3] and s[3].max >= b[1]]
        if not hit: continue
        for r in f.read_row_group(g).to_pylist():
            z = r['bbox']
            for q in hit:
                b = AREAS[q]
                if z['xmin'] <= b[2] and z['xmax'] >= b[0] and z['ymin'] <= b[3] and z['ymax'] >= b[1]:
                    o = {c: v for c, v in r.items() if v is not None and c not in ('geometry', 'bbox')}; o['geometry'] = shapely.wkb.loads(r['geometry']).__geo_interface__; res.append((q, o))
    return y, res
def main(out):
    os.makedirs(out, exist_ok=True); jobs = [(y, k, n) for t, y in SETS for k, n in files(t, y)]; print(len(jobs), '파일'); acc = {(q, y): [] for q in AREAS for _, y in SETS}; t0 = time.time()
    with cf.ThreadPoolExecutor(32) as ex:
        for y, res in ex.map(one, jobs):
            for q, o in res: acc[q, y].append(o)
    for (q, y), l in acc.items(): json.dump(l, open(f'{out}/{q}-{y}.json', 'w'), ensure_ascii=False, default=str); print(q, y, len(l))
    print(round(time.time() - t0), '초')
if __name__ == '__main__': main(sys.argv[1])
