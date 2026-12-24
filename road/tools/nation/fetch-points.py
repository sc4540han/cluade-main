import sys; W=sys.argv[1]; sys.argv=['x','aux']; exec(open(__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/fetch.py').read().split("mode=sys.argv[1]")[0])
import pickle
kr=pickle.load(open(O+'kr.pkl','rb')); P=max((shapely.wkb.loads(b) for c,b in kr if c=='land'),key=lambda p:p.area).simplify(.0008).buffer(.02); shapely.prepare(P)
T,Y,cls={'infra':('base','infrastructure',['traffic_signals','bus_stop','crossing','toll_booth','crosswalk']),'use':('base','land_use',['school','kindergarten','park','garden','recreation_ground','military']),'water':('base','water',None)}[W]
def one(a):
    o=[]
    for F,g,n in groups(*a):
        t=F.read_row_group(g,columns=['class','subtype','bbox']); b=t['bbox'].combine_chunks(); x=b.field('xmin').to_numpy(); y=b.field('ymin').to_numpy(); x2=b.field('xmax').to_numpy(); y2=b.field('ymax').to_numpy(); m=(x2>124.5)&(x<131)&(y2>33)&(y<38.7)
        if cls: m&=pc.is_in(t['class'],pa.array(cls)).to_numpy(zero_copy_only=False)
        K=np.where(m)[0]
        if not len(K): continue
        r=F.read_row_group(g,columns=['class','subtype','names','geometry','source_tags']).take(pa.array(K)).to_pylist(); G=shapely.from_wkb([z['geometry'] for z in r]); q=shapely.intersects(P,G)
        o+=[(('S' if dict(z.get('source_tags') or []).get('crossing')=='traffic_signals' or dict(z.get('source_tags') or []).get('crossing:signals')=='yes' else ''),z['class'],(z['names'] or {}).get('primary') or '',z['geometry']) for z,k in zip(r,q) if k]
    return o
acc=[]; t0=time.time()
with cf.ThreadPoolExecutor(6) as ex:
    for o in ex.map(one,f.files(T,Y)): acc+=o
import collections; pickle.dump(acc,open(O+W+'.pkl','wb')); print(W,len(acc),collections.Counter(a[1] for a in acc).most_common(12),sum(len(a[3]) for a in acc)//2**20,'MB',round(time.time()-t0))
