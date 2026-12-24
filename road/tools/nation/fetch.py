import sys,json,time,pickle,concurrent.futures as cf,importlib.util,shapely,shapely.wkb,numpy as np
import pyarrow.parquet as pq, pyarrow.compute as pc, pyarrow as pa
D=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__))); sys.path.insert(0,D); sys.argv=['x',sys.argv[1]]
sp=importlib.util.spec_from_file_location('f',D+'/fetch-map.py'); f=importlib.util.module_from_spec(sp); sp.loader.exec_module(f)
O=__import__('os').environ.get('NATION_DIR','/tmp/nation')+'/all/'; BB=(124.5,33.0,131.0,38.7)
def groups(k,n,t=None):
    u=f.B+k; t=f.get(u,max(0,n-2**20),n-1); F=pq.ParquetFile(f.Rng(u,n,t)); md=F.metadata; ix={md.schema.column(i).path:i for i in range(md.num_columns)}
    for g in range(md.num_row_groups):
        s=[md.row_group(g).column(ix['bbox.'+c]).statistics for c in('xmin','ymin','xmax','ymax')]
        if s[0].min<=BB[2] and s[2].max>=BB[0] and s[1].min<=BB[3] and s[3].max>=BB[1]: yield F,g,md.row_group(g).num_rows
mode=sys.argv[1]; t0=time.time()
if mode=='border':
    def one(a):
        o=[]
        for F,g,n in groups(*a):
            T=F.read_row_group(g,columns=['country','subtype','class']); m=pc.and_(pc.equal(T['country'],'KR'),pc.equal(T['subtype'],'country')); K=[i for i,x in enumerate(m.to_pylist()) if x]
            if K: G=F.read_row_group(g,columns=['geometry','class']).take(K).to_pylist(); o+=[(x['class'],x['geometry']) for x in G]
        return o
    acc=[]
    with cf.ThreadPoolExecutor(12) as ex:
        for o in ex.map(one,f.files('divisions','division_area')): acc+=o
    print([(c,len(b),shapely.wkb.loads(b).area) for c,b in acc]); pickle.dump(acc,open(O+'kr.pkl','wb'))
if mode=='roads':
    kr=pickle.load(open(O+'kr.pkl','rb')); P=max((shapely.wkb.loads(b) for c,b in kr if c=='land'),key=lambda p:p.area); P=P.simplify(.0008).buffer(.004); shapely.prepare(P)
    KEEP=pa.array(['motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','track'])
    cols=['id','subtype','class','subclass','names','connectors','road_flags','speed_limits','access_restrictions','level_rules','geometry']
    def one(a):
        o=[]
        for F,g,n in groups(*a):
            C=F.read_row_group(g,columns=['class','bbox']); b=C['bbox'].combine_chunks(); m=pc.is_in(C['class'],KEEP).to_numpy(zero_copy_only=False)&(b.field('xmax').to_numpy()>=BB[0])&(b.field('xmin').to_numpy()<=BB[2])&(b.field('ymax').to_numpy()>=BB[1])&(b.field('ymin').to_numpy()<=BB[3]); K=np.where(m)[0]
            if not len(K): continue
            T=F.read_row_group(g,columns=cols).take(pa.array(K)); G=shapely.from_wkb(T['geometry'].to_pylist()); q=shapely.contains(P,shapely.points(shapely.get_coordinates(shapely.get_point(G,0)))); K=np.where(q)[0]
            if len(K): o+=T.take(pa.array(K)).to_pylist()
        return o
    n=0
    with cf.ThreadPoolExecutor(6) as ex, open(O+'roads.pkl','wb') as w:
        for o in ex.map(one,f.files('transportation','segment')):
            if o: pickle.dump(o,w); n+=len(o); print(n,round(time.time()-t0),flush=True)
print('끝',round(time.time()-t0),'초')
