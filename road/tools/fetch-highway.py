"""전국 고속도로와 자동차전용도로(motorway, trunk)를 Overture에서 받는다.  python3 fetch-highway.py <출력 json>"""
import sys,os; D=os.path.dirname(os.path.abspath(__file__))
import importlib.util,json,time,concurrent.futures as cf,shapely.wkb
sp=importlib.util.spec_from_file_location('f',D+'/fetch-map.py'); f=importlib.util.module_from_spec(sp); sp.loader.exec_module(f)
import pyarrow.parquet as pq
b=(126.0,33.0,129.7,38.7); keep={'motorway','trunk'}
def one(a):
    k,n=a; u=f.B+k; t=f.get(u,max(0,n-2**20),n-1); F=pq.ParquetFile(f.Rng(u,n,t)); md=F.metadata; ix={md.schema.column(i).path:i for i in range(md.num_columns)}; o=[]
    for g in range(md.num_row_groups):
        s=[md.row_group(g).column(ix['bbox.'+c]).statistics for c in('xmin','ymin','xmax','ymax')]
        if not(s[0].min<=b[2] and s[2].max>=b[0] and s[1].min<=b[3] and s[3].max>=b[1]): continue
        cols=['id','bbox','subtype','class','names','connectors','routes','road_flags','speed_limits','access_restrictions','destinations','level_rules','geometry']
        T=F.read_row_group(g,columns=[c for c in cols])
        c=T.column('class').to_pylist()
        K=[i for i,x in enumerate(c) if x in keep]
        if not K: continue
        T=T.take(K)
        for r in T.to_pylist():
            z=r['bbox']
            if z['xmin']<=b[2] and z['xmax']>=b[0] and z['ymin']<=b[3] and z['ymax']>=b[1]:
                q={c:v for c,v in r.items() if v is not None and c not in('bbox','geometry')}; q['P']=[list(p) for p in shapely.wkb.loads(r['geometry']).coords]; o.append(q)
    return o
t0=time.time(); L=f.files('transportation','segment'); acc=[]
with cf.ThreadPoolExecutor(16) as ex:
    for o in ex.map(one,L): acc+=o
json.dump(acc,open(sys.argv[1],'w'),ensure_ascii=False,default=str); print(len(acc),round(time.time()-t0),'s')
