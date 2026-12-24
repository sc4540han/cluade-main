# 1단계: 토막을 연결점마다 나누고 속성을 붙인다 → p1.pkl (묶음마다)
import pickle,shapely,numpy as np,time,multiprocessing as mp,re,collections
from pyproj import Transformer
O=__import__('os').environ.get('NATION_DIR','/tmp/nation')+'/all/'; C=['motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','track']
def val(l,m,k):
    for r in l or []:
        b=r.get('between')
        if not b or b[0]<=m<=b[1]:
            v=r.get(k)
            if v is not None: yield v
def prep(o):
    tr=Transformer.from_crs(4326,'+proj=tmerc +lat_0=36.3 +lon_0=128 +ellps=GRS80 +units=m',always_xy=True); r=[]
    G=shapely.from_wkb([x['geometry'] for x in o]); G=shapely.transform(G,lambda c:(lambda t:np.array([t[0],-t[1]]).T)(np.array(tr.transform(c[:,0],c[:,1]))))
    for x,g in zip(o,G):
        c=shapely.get_coordinates(g); at=sorted((k['at'],k['connector_id']) for k in x['connectors'] or [])
        if len(c)<2 or len(at)<2: continue
        d=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(c,axis=0).T))]); T=d[-1]; nm=(x['names'] or {}).get('primary') or ''; cl=C.index(x['class'])
        for (a,i),(b,j) in zip(at,at[1:]):
            if (b-a)*T<.05 or i==j and (b-a)*T<20: continue
            m=(a+b)/2; fl=set(v for z in val(x['road_flags'],m,'values') for v in z)
            if fl&{'is_under_construction','is_abandoned','is_indoor'}: continue
            back=fwd=True; deny=0
            for q in x['access_restrictions'] or []:
                bt=q.get('between'); w=q.get('when') or {}
                if bt and not bt[0]<=m<=bt[1]: continue
                if q['access_type']=='denied' and not any(w.get(k) for k in('mode','during','vehicle','using','recognized')):
                    if w.get('heading')=='backward': back=False
                    elif w.get('heading')=='forward': fwd=False
                    else: deny=1
            if not(back or fwd): deny=1; back=fwd=True
            sp=next(iter(z['value'] for z in val(x['speed_limits'],m,'max_speed') if z.get('unit','km/h')=='km/h'),0); lv=next(iter(val(x['level_rules'],m,'value')),0)
            p=[np.interp(a*T,d,c[:,k]) for k in(0,1)]; q=[np.interp(b*T,d,c[:,k]) for k in(0,1)]; w=np.vstack([p,c[(d>a*T+.3)&(d<b*T-.3)],q])
            if not fwd: w=w[::-1]; i2,j2=j,i
            else: i2,j2=i,j
            r.append((i2,j2,cl|(0 if back and fwd else 16)|(32 if 'is_bridge' in fl else 0)|(64 if 'is_tunnel' in fl else 0)|(128 if 'is_link' in fl else 0)|(256 if deny else 0),int(sp),int(lv),nm,w.astype(np.float32) if 0 else np.round(w*4).astype(np.int32),x['id'] if cl<2 else 0))
    return r
def gen():
    with open(O+'roads.pkl','rb') as f:
        while 1:
            try: o=pickle.load(f)
            except EOFError: return
            for i in range(0,len(o),20000): yield o[i:i+20000]
if __name__=='__main__':
    t0=time.time(); n=0; K=collections.Counter()
    with mp.Pool(4) as p, open(O+'p1.pkl','wb') as w:
        for r in p.imap(prep,gen()): pickle.dump(r,w,4); n+=len(r); K.update(e[4] for e in r)
    print('끝',n,round(time.time()-t0),K.most_common(9))
