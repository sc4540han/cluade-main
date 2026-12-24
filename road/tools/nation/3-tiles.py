# 3단계: 10 km 칸마다 도로 조각과 건물 조각을 쓴다. 전국 간선망은 net.txt
import pickle,numpy as np,collections,zlib,sys,time,base64,os,shapely,json,multiprocessing as mp,re
O=__import__('os').environ.get('NATION_DIR','/tmp/nation')+'/all/'; OUT=sys.argv[1]; TS=40000 # 0.25 m 눈금의 칸 크기
def vi(a):
    a=np.asarray(a,np.int64).ravel(); a=np.where(a>=0,2*a,-2*a-1); out=np.zeros((len(a),6),np.uint8); m=np.zeros((len(a),6),bool); m[:,0]=True; x=a
    for k in range(6):
        n=x>>7; out[:,k]=(x&127)|np.where(n>0,128,0)
        if k<5: m[:,k+1]=m[:,k]&(n>0)
        x=n
    return out[m].tobytes()
def sec(*l): # 구역마다 [길이, 내용]
    return b''.join(vi([len(b)])+b for b in l)
def put(name,b):
    c=zlib.compressobj(9,zlib.DEFLATED,-15); z=c.compress(b)+c.flush(); open(f'{OUT}/{name}.txt','wb').write(base64.b64encode(z)); return len(z)
D=lambda a:np.diff(np.asarray(a,np.int64),prepend=0)
def rings(l,ox,oy): # [고리, ...]의 목록 → 점 수, 좌표
    n=[];P=[]
    for r in l: c=np.round((np.asarray(r)-[ox,oy])).astype(np.int64)[:-1]; n.append(len(c)); P.append(np.vstack([c[:1],np.diff(c,axis=0)]))
    P=np.vstack(P) if P else np.zeros((0,2),int); return vi(n)+b'',vi(P[:,0]),vi(P[:,1])
def polys(g):
    for p in (g.geoms if hasattr(g,'geoms') else [g]):
        if p.geom_type=='Polygon' and p.area>60: yield p
def bldtile(a):
    (tx,ty),P,n,h=a; s=np.concatenate([[0],np.cumsum(n)[:-1]]); ox,oy=tx*20000,ty*20000 # 0.5 m 눈금
    c=(((P[s,1]-oy)//500).clip(0,39)*40+((P[s,0]-ox)//500).clip(0,39)); o=np.lexsort((P[s,0],c)); W=[np.diff(P[s[j]:s[j]+n[j]],axis=0) for j in o]; W=np.concatenate(W); st=P[s[o]]-[ox,oy]
    R=(sec(vi(np.bincount(c,minlength=1600)),bytes(n[o].clip(0,255).astype(np.uint8)),bytes(h[o].astype(np.uint8)),vi(D(st[:,0])),vi(D(st[:,1])),vi(W[:,0]),vi(W[:,1])))
    if len(zlib.compress(R,6))>45000: return put(f'b{tx}_{ty}',R),(tx,ty),None
    return 0,(tx,ty),R
if __name__=='__main__':
    t0=time.time(); lap=lambda *a:print(round(time.time()-t0),*a,flush=True); os.makedirs(OUT,exist_ok=True)
    # ---------- 건물 ----------
    PP=[];NN=[];HH=[]
    with open(O+'bld.pkl','rb') as f:
        while 1:
            try: q=pickle.load(f)
            except EOFError: break
            G=shapely.from_wkb(q[0]); G=np.where(shapely.get_type_id(G)==6,shapely.get_geometry(G,0),G); R=shapely.get_exterior_ring(G); n=shapely.get_num_coordinates(R)-1; c=shapely.get_coordinates(R); s=np.concatenate([[0],np.cumsum(n+1)[:-1]]); last=np.zeros(len(c),bool); last[s+n]=True; c=np.round(c[~last]*[2,-2]).astype(np.int64); h=np.array([a or (b or 0)*3.6 for a,b in zip(q[2],q[3])],float); h=np.where((h>0)&(h<2.5),2.5,h); h=np.where(h<=180,np.round(h),180+np.round((h-180)/6)).clip(0,255)
            k=(q[1]>=12)&(n<255)&(n>2); keep=np.repeat(k,n); PP.append(c[keep]);NN.append(n[k]);HH.append(h[k])
    P=np.concatenate(PP);n=np.concatenate(NN);h=np.concatenate(HH); s=np.concatenate([[0],np.cumsum(n)[:-1]]); lap('건물',len(n),'높이 있음',(h>0).sum()); tk=(P[s,0]//20000)*10000+(P[s,1]//20000); ar=np.concatenate([[0],0*n])[:-1]
    fp=P[s]//500; dens=collections.Counter(); 
    u,ct=np.unique(fp[:,0]*100000+fp[:,1],return_counts=True); dens=dict(zip(u.tolist(),ct.tolist()))
    o=np.argsort(tk,kind='stable'); jobs=[]; b=np.flatnonzero(np.diff(tk[o],prepend=-10**9))
    for i,j in zip(b,list(b[1:])+[len(o)]):
        k=o[i:j]; K=tk[k[0]]; tx=round(K/10000); ty=int(K-tx*10000); q=np.concatenate([P[s[x]:s[x]+n[x]] for x in k]); jobs.append(((tx,ty),q,n[k],h[k]))
    with mp.Pool(4) as p: z=p.map(bldtile,jobs,chunksize=4)
    BI={q[1]:q[2] for q in z}; z=[q[0] for q in z if q[0]]; lap('따로 둔 건물 칸',len(z),'MB',sum(z)/2**20,'최대 KB',max(z)//1024); del jobs,P,PP
    # ---------- 도로 ----------
    g=pickle.load(open(O+'g.pkl','rb')); X,A,B,at,sp,nm,ln,hm,nh,sig,comp=[g[k] for k in('X','A','B','at','sp','nm','ln','hm','nh','sig','comp')]; W=g['W']; nw=g['nw']; ws=np.concatenate([[0],np.cumsum(nw)[:-1]]); names=g['names']; N=len(X); E=len(A)
    T=X//TS; tn=T[:,0]*10000+T[:,1]; o=np.lexsort((X[:,0],X[:,1]//2000,tn)); loc=np.zeros(N,int); st=np.flatnonzero(np.diff(tn[o],prepend=-10**9)); base=np.zeros(N,int); base[st]=st; base=np.maximum.accumulate(base); loc[o]=np.arange(N)-base
    from pyproj import Transformer; tr=Transformer.from_crs(4326,'+proj=tmerc +lat_0=36.3 +lon_0=128 +ellps=GRS80 +units=m',always_xy=True)
    pj=lambda G:shapely.transform(G,lambda c:(lambda t:np.array([t[0]*4,-t[1]*4]).T)(np.array(tr.transform(c[:,0],c[:,1]))))
    use=pickle.load(open(O+'use.pkl','rb')); sch=[(q[2],q[3]) for q in use if q[1] in('school','kindergarten') and ('초등' in q[2] or '유치' in q[2] or q[1]=='kindergarten')]; SG=pj(shapely.from_wkb([q[1] for q in sch])); SG=SG[shapely.area(SG)>16*200]
    mid=np.zeros((E,2)); cl=at&15; cand=np.where((cl>=2)&(cl<=7))[0]; L=shapely.linestrings(W[np.repeat(np.isin(np.arange(E),cand),nw)].astype(float),indices=np.repeat(np.arange(len(cand)),nw[cand])); t=shapely.STRtree(L); zone=shapely.buffer(SG,45*4,quad_segs=2); a_,b_=t.query(zone,predicate='intersects'); inter=shapely.length(shapely.intersection(L[b_],zone[a_])); school=np.zeros(E,bool); school[cand[b_[inter>shapely.length(L[b_])*.3]]]=True; lap('학교 앞 구간',school.sum())
    # 간선망
    m=(cl<=4)&((at&256)==0)&(comp[A]!=1)&(comp[B]!=1); e=np.where(m)[0]; one=(at&16)>0; adj=collections.defaultdict(list)
    for k in e: adj[A[k]].append(k); adj[B[k]].append(k)
    thru=set()
    for x,l in adj.items():
        if len(l)==2 and l[0]!=l[1]:
            a,b=l
            if one[a]!=one[b] or one[a] and (A[a]==x)==(A[b]==x) or cl[a]!=cl[b] or (at[a]&128)!=(at[b]&128): continue
            thru.add(x)
    V0=np.array([100,65,50,45,38,25,30,15,12,12])/3.6; vel=np.where(sp>0,np.minimum(sp,110)/3.6*np.where(cl==0,.92,.72),V0[cl]); vel=np.where((at&128)>0,np.minimum(vel,45/3.6),vel); used=set(); out=[]
    for k in e:
        if k in used or A[k] in thru and B[k] in thru: continue
        s=A[k] if A[k] not in thru else B[k]; used.add(k); q=ln[k]; w=ln[k]/vel[k]; x=B[k] if s==A[k] else A[k]; f=k; big=(ln[k],nm[k]); s0=s; ch=[(k,s==A[k])]
        while x in thru:
            a,b=adj[x]; y=b if a==f else a
            if y in used: break
            used.add(y); ch.append((y,A[y]==x)); q+=ln[y]; w+=ln[y]/vel[y]; x=B[y] if A[y]==x else A[y]; f=y; big=max(big,(ln[y],nm[y]))
        if s0!=A[k] and one[k]: s,x=x,s; ch=[(y,not z) for y,z in ch[::-1]]
        out.append((s,x,q,w,cl[k]|(16 if one[k] else 0)|(32 if at[k]&128 else 0),big[1],ch))
    u=np.unique([q[0] for q in out]+[q[1] for q in out]); u=u[np.lexsort((X[u,0],loc[u]*0,tn[u]))]; ix=np.full(N,-1); ix[u]=np.arange(len(u)); out.sort(key=lambda q:(ix[q[0]],ix[q[1]])); a=ix[[q[0] for q in out]]; b=ix[[q[1] for q in out]]; un=sorted({q[5] for q in out}); ni={k:i for i,k in enumerate(un)}
    # 나들목 표지: 고속도로 원자료에서 좌표로 맞춘다
    from scipy.spatial import cKDTree
    hw=json.load(open(O+'../map/korea-hw.json')); lab={}; tree=cKDTree(X[u]/4.); seg={q['id']:q for q in hw}
    for q in hw:
        for d in q.get('destinations') or []:
            t=[z['value'] for z in d.get('labels') or [] if z['type']!='route_ref' and not z['value'].isdigit() and re.search('[가-힣]',z['value'])]; z=seg.get(d.get('to_segment_id'))
            if not t or not z or not any('is_link' in v['values'] for v in z.get('road_flags',[])): continue
            i=next((c['at'] for c in q['connectors'] if c['connector_id']==d.get('to_connector_id')),None); c=q['P'][-1] if i is None or i>.5 else q['P'][0]; x,y=tr.transform(*c); r,j=tree.query([x,-y])
            if r<3: lab.setdefault(int(j),[]); lab[int(j)]+=[v for v in t if v not in lab[int(j)]]
    lk=sorted(lab); z=put('net',sec(vi(D(X[u,0])),vi(D(X[u,1])),vi(D(T[u,0]*200+T[u,1])),vi(D(loc[u])),vi(comp[u]),vi(D(a)),vi(b-a),vi(np.round([q[2] for q in out])),vi(np.round([q[3]*2 for q in out])),bytes([q[4] for q in out]),vi([ni[q[5]] for q in out]),'\n'.join(names[k] for k in un).encode(),vi(D(lk)),'\n'.join(' '.join(lab[k][:3]) for k in lk).encode())); lap('간선망 점',len(u),'구간',len(out),'KB',z//1024,'나들목 표지',len(lk))
    # 고속도로 선형: 간선망의 고속도로 구간마다 점, 제한속도, 터널, 다리
    n=[];P0=[];PD=[];ra=[];rn=[]; id_=[]
    for i,q in enumerate(out):
        if q[4]&15: continue
        id_.append(i); c=[]; rr=[]
        for y,fw in q[6]:
            w=W[ws[y]:ws[y]+nw[y]]; w=w if fw else w[::-1]; v=(min(12,int(sp[y])//10),int(at[y]>>6&1),int(at[y]>>5&1)); p0=sum(len(z) for z in c)
            if not rr or rr[-1][1]!=v: rr.append((max(0,p0-1),v))
            c.append(w if not c else w[1:])
        c=np.concatenate(c); n.append(len(c)); P0.append(c[0]); PD.append(np.diff(c,axis=0)); rn.append(len(rr)); ra+=[(a,v[0]|v[1]<<4|v[2]<<5) for a,v in rr]
    PD=np.concatenate(PD); P0=np.array(P0); dem5=np.load(O+'dem.npy')[::2,::2]; q5=np.round(dem5.clip(-1)/2).astype(int); land=dem5>0
    z=put('hw',sec(vi(D(id_)),vi(n),vi(D(P0[:,0])),vi(D(P0[:,1])),vi(PD[:,0]),vi(PD[:,1]),vi(rn),vi([a for a,_ in ra]),bytes(v for _,v in ra),vi(q5.shape),vi(np.diff(q5,axis=1,prepend=0)))); lap('고속도로 구간',len(id_),'KB',z//1024)
    if len(sys.argv)>2: sys.exit()
    # 칸
    ta,tb=tn[A],tn[B]; S=[(ta,np.arange(E))]; o1=np.concatenate([np.arange(E),np.where(ta!=tb)[0]]); t1=np.concatenate([ta,tb[ta!=tb]]); q=np.argsort(t1,kind='stable'); o1=o1[q]; t1=t1[q]; bnd=np.flatnonzero(np.diff(t1,prepend=-10**9)); par=collections.Counter(); kk=np.zeros(E,int)
    for k in range(E): z=(A[k],B[k]) if A[k]<B[k] else (B[k],A[k]); kk[k]=par[z]; par[z]+=1
    nodes=collections.defaultdict(list); s2=list(st)+[N]
    for i in range(len(st)): nodes[int(tn[o[s2[i]]])]=o[s2[i]:s2[i+1]]
    dem=np.load(O+'dem.npy'); inf=pickle.load(open(O+'infra.pkl','rb')); bs=[q for q in inf if q[1]=='bus_stop']; bp=shapely.get_coordinates(pj(shapely.centroid(shapely.from_wkb([q[3] for q in bs])))).round().astype(int); bt=(bp[:,0]//TS)*10000+bp[:,1]//TS; bi=collections.defaultdict(list)
    for i,k in enumerate(bt): bi[int(k)].append(i)
    wa=pickle.load(open(O+'water.pkl','rb')); WG=pj(shapely.from_wkb([q[3] for q in wa if q[1] not in('stream','ditch','drain','spring','swimming_pool','wastewater','fountain')])); WG=WG[shapely.area(WG)>16*250]; WG=shapely.make_valid(shapely.simplify(WG,12)); wt=shapely.STRtree(WG)
    GR=pj(shapely.from_wkb([q[3] for q in use if q[1] in('park','garden','recreation_ground')])); GR=GR[shapely.area(GR)>16*300]; GR=shapely.make_valid(shapely.simplify(GR,8)); gt=shapely.STRtree(GR)
    kr=pickle.load(open(O+'kr.pkl','rb')); land=pj(np.array([shapely.from_wkb(b) for c,b in kr if c=='land']))[0]; land=shapely.make_valid(shapely.simplify(land,16)); lp=[p for p in polys(land)]; lt=shapely.STRtree(lp); lap('물',len(WG),'공원',len(GR))
    tot=[];lst=[]
    for i,j in zip(bnd,list(bnd[1:])+[len(o1)]):
        K=int(t1[i]); tx=round(K/10000); ty=K-tx*10000; es=o1[i:j]; es=es[np.lexsort((loc[A[es]],ta[es]!=K))]; nd=nodes.get(K,np.zeros(0,int)); ox,oy=tx*TS,ty*TS; n0=len(nd); ext={}
        def idx(x):
            if tn[x]==K: return loc[x]
            return n0+ext.setdefault(x,len(ext))
        ea=np.array([idx(x) for x in A[es]]); eb=np.array([idx(x) for x in B[es]]); ex=np.array(list(ext) or [],int); un=np.unique(nm[es]); ni=np.searchsorted(un,nm[es]); lens=nw[es]; wi=np.repeat(ws[es]-np.concatenate([[0],np.cumsum(lens)[:-1]]),lens)+np.arange(lens.sum()); w=W[wi]; dw=np.diff(w,axis=0,prepend=w[:1]); hd=np.zeros(len(w),bool); hd[np.concatenate([[0],np.cumsum(lens)[:-1]])]=True; tl=np.zeros(len(w),bool); tl[np.cumsum(lens)-1]=True; dw=dw[~hd&~tl]
        c1=(cl[es]|(16*one[es])|np.where(at[es]&128,32,0)|np.where(at[es]&256,64,0)|np.where(school[es],128,0)).astype(np.uint8); c2=((sp[es]//10).clip(0,15)|np.where(at[es]&32,16,0)|np.where(at[es]&64,32,0)|(kk[es].clip(0,3)<<6)).astype(np.uint8)
        sp1=lambda v,f=1:(lambda q:vi(D(q))+b'')(np.flatnonzero(v)); NZ=lambda v,f:sec(vi(D(np.flatnonzero(v))),vi(np.round(np.asarray(v)[np.flatnonzero(v)]*f)))
        bx=shapely.box(ox,oy,ox+TS,oy+TS); 
        def clip(G,t):
            q=t.query(bx,predicate='intersects'); 
            if not len(q): return []
            return [p for h in shapely.intersection(shapely.make_valid(np.array([G[k] for k in q])),bx) for p in polys(h)]
        wl=clip(WG,wt); ll=clip(lp,lt); sea=bx.difference(shapely.union_all(ll)) if ll else bx; wl+=[p for p in polys(sea) if p.area>16*400]; gl=clip(GR,gt)
        def pk(l):
            R=[];c=[]
            for p in l: R.append(p.exterior.coords); h=[z for z in p.interiors if shapely.Polygon(z).area>16*150]; R+= [z.coords for z in h]; c.append(1+len(h))
            return (vi(c),)+rings(R,ox,oy)
        iy=(ty*10000+280000)//250; ixx=(tx*10000+330000)//250; q=np.zeros((41,41)); y0,x0=max(0,iy),max(0,ixx); v=dem[y0:iy+41,x0:ixx+41]; q[y0-iy:y0-iy+v.shape[0],x0-ixx:x0-ixx+v.shape[1]]=v; q=np.round(q.clip(-1)/2).astype(int)
        dn=np.array([[min(15,int(np.ceil(np.sqrt(dens.get((tx*40+cx)*100000+ty*40+cy,0)*1.6)))) for cx in range(40)] for cy in range(40)]); b_=np.array(bi.get(K,[]),int)
        z=put(f'r{tx}_{ty}',sec(vi([n0,len(ex),len(es),0 if (tx,ty) not in BI else 1 if BI[tx,ty] is None else 2]),vi(D(X[nd,0]-ox)),vi(D(X[nd,1]-oy)),vi(X[ex,0]-ox),vi(X[ex,1]-oy),vi(T[ex,0]-tx),vi(T[ex,1]-ty),vi(loc[ex]),vi(D(ea)),vi(eb-ea),bytes(c1),bytes(c2),vi(ni),vi(lens-2),vi(dw[:,0]),vi(dw[:,1]),'\n'.join(names[k] for k in un).encode(),vi(D(np.flatnonzero(sig[nd]))),NZ(comp[nd],1),NZ(nh[nd],2),NZ(hm[es],2),NZ(ix[nd]+1,1),vi(D(bp[b_,0]-ox)),vi(D(bp[b_,1]-oy)),'\n'.join(bs[k][2] for k in b_).encode(),vi(np.diff(q.ravel(),prepend=0)),bytes(dn.astype(np.uint8).ravel()),*pk(wl),*pk(gl),BI.get((tx,ty)) or b''))
        tot.append(z); lst.append((tx,ty))
    lap('도로 칸',len(tot),'MB',sum(tot)/2**20,'최대 KB',max(tot)//1024); json.dump(dict(r=lst,b=0),open(O+'list.json','w')); lap('끝')
