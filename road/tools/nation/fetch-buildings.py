import sys; sys.argv=['x','bld']; exec(open(__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/fetch.py').read().split("mode=sys.argv[1]")[0])
import pickle,collections,multiprocessing as mp,zlib
from pyproj import Transformer
def work(job):
    a,gs=job; tr=Transformer.from_crs(4326,'+proj=tmerc +lat_0=36.3 +lon_0=128 +ellps=GRS80 +units=m',always_xy=True)
    kr=pickle.load(open(O+'kr.pkl','rb')); P=max((shapely.wkb.loads(b) for c,b in kr if c=='land'),key=lambda p:p.area).simplify(.0008).buffer(.002); shapely.prepare(P)
    k,n=a; u=f.B+k; F=pq.ParquetFile(f.Rng(u,n,f.get(u,max(0,n-2**20),n-1))); out=[]
    for g in gs:
        T=F.read_row_group(g,columns=['bbox','height','num_floors','class','subtype','sources','geometry','names']); b=T['bbox'].combine_chunks(); x=b.field('xmin').to_numpy(); y=b.field('ymin').to_numpy(); m=(x>124.5)&(x<131)&(y>33)&(y<38.7); K=np.where(m)[0]
        if len(K): K=K[shapely.contains(P,shapely.points(x[K],y[K]))]
        if not len(K): continue
        T=T.take(pa.array(K)); G=shapely.from_wkb(T['geometry'].to_pylist()); G=shapely.transform(G,lambda c:np.array(tr.transform(c[:,0],c[:,1])).T)
        out.append((shapely.to_wkb(shapely.simplify(G,.6),output_dimension=2),np.round(shapely.area(G)),T['height'].to_pylist(),T['num_floors'].to_pylist(),T['subtype'].to_pylist(),T['class'].to_pylist(),[s[0]['dataset'] for s in T['sources'].to_pylist()],[ (z or {}).get('primary') for z in T['names'].to_pylist()]))
    return out
if __name__=='__main__':
    J=[]; 
    for a,r in pickle.load(open(O+'bjobs.pkl','rb')):
        g=[x[0] for x in r]; J+=[(a,g[i:i+6]) for i in range(0,len(g),6)]
    n=0; C=collections.Counter(); H=0; t0=time.time()
    with mp.Pool(4) as p, open(O+'bld.pkl','wb') as w:
        for o in p.imap_unordered(work,J):
            for q in o: pickle.dump(q,w); n+=len(q[1]); C.update(q[6]); H+=sum(1 for h,l in zip(q[2],q[3]) if h or l)
            print(n,H,dict(C),round(time.time()-t0),flush=True)
    print('끝')
