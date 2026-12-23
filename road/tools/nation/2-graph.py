# 2단계: 그래프. 곧게 이어지는 점 합치기, 신호, 높이, 이어진 덩어리 → g.pkl
import pickle,shapely,numpy as np,time,collections,heapq
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
O=__import__('os').environ.get('NATION_DIR','/tmp/nation')+'/all/'; t0=time.time(); lap=lambda *a:print(round(time.time()-t0),*a,flush=True)
ids={}; A=[];B=[];at=[];sp=[];lv=[];nm=[];W=[];uid=[]; names={'':0}
with open(O+'p1.pkl','rb') as f:
    while 1:
        try: r=pickle.load(f)
        except EOFError: break
        for i,j,a,s,l,n,w,u in r:
            A.append(ids.setdefault(i,len(ids))); B.append(ids.setdefault(j,len(ids))); at.append(a); sp.append(s); lv.append(l); nm.append(names.setdefault(n,len(names))); W.append(w); uid.append(u)
lap('읽음',len(A),len(ids)); N=len(ids); del ids
X=np.zeros((N,2),np.int32)
for a,b,w in zip(A,B,W): X[a]=w[0]; X[b]=w[-1]
at=np.array(at); cl=at&15; A=np.array(A);B=np.array(B); sp=np.array(sp); lv=np.array(lv); nm=np.array(nm)
# 신호
inf=pickle.load(open(O+'infra.pkl','rb')); from pyproj import Transformer; tr=Transformer.from_crs(4326,'+proj=tmerc +lat_0=36.3 +lon_0=128 +ellps=GRS80 +units=m',always_xy=True)
def pts(k):
    g=shapely.centroid(shapely.from_wkb([a[3] for a in k])); c=shapely.get_coordinates(g); x,y=tr.transform(c[:,0],c[:,1]); return np.stack([x,-y],1)
SG=pts([a for a in inf if a[1]=='traffic_signals' or a[0]=='S']); deg=np.bincount(A,minlength=N)+np.bincount(B,minlength=N)
big=(cl<=3)&((at&(64|128))==0); hv=cl<=4
nb=collections.defaultdict(set)
for e in np.where(big)[0]:
    nb[A[e]].add(nm[e] or -cl[e]-1); nb[B[e]].add(nm[e] or -cl[e]-1)
tc=np.bincount(np.concatenate([A[hv],B[hv]]),minlength=N); d,_=cKDTree(SG*4).query(X,distance_upper_bound=22*4); sig=(deg>2)&(tc>0)&(d<22*4)
for n,s in nb.items():
    if len(s)>1 and deg[n]>2: sig[n]=True
lap('신호',sig.sum(),'신호 점',len(SG))
# 합치기
E1=np.full(N,-1); E2=np.full(N,-1); order=np.arange(len(A))
for e in range(len(A)):
    for n in (A[e],B[e]):
        if E1[n]<0: E1[n]=e
        elif E2[n]<0: E2[n]=e
ok=(deg==2)&(E2>=0)&(E1!=E2); e1,e2=E1,E2; same=lambda v:(v[e1]==v[e2])
ok&=same(at)&same(sp)&same(lv)&same(nm)&(~sig); one=(at[e1]&16)>0; n_=np.arange(N); ok&=~one|((A[e1]==n_)!=(A[e2]==n_)); lap('합칠 점',ok.sum())
used=np.zeros(len(A),bool); out=[]
def other(e,n): return B[e] if A[e]==n else A[e]
def line(e,n): return W[e] if A[e]==n else W[e][::-1]
for e in range(len(A)):
    if used[e]: continue
    if ok[A[e]] and ok[B[e]]: continue # 가운데 토막은 끝에서부터 잇는다
    s=A[e] if not ok[A[e]] else B[e]; ch=[line(e,s)]; used[e]=True; n=other(e,s); f=e; rev=A[e]!=s
    while ok[n]:
        g=E2[n] if E1[n]==f else E1[n]
        if used[g]: break
        used[g]=True; ch.append(line(g,n)[1:]); n=other(g,n); f=g
    w=np.concatenate(ch) if len(ch)>1 else ch[0]
    if rev and at[e]&16: s,n=n,s; w=w[::-1]
    out.append((s,n,at[e],sp[e],lv[e],nm[e],w,uid[e]))
lap('구간',len(out),'남은 고리',(~used).sum())
A=np.array([o[0] for o in out]);B=np.array([o[1] for o in out]);at=np.array([o[2] for o in out]);sp=np.array([o[3] for o in out]);lv=np.array([o[4] for o in out]);nm=np.array([o[5] for o in out]);uid=[o[7] for o in out]
L=shapely.simplify(shapely.linestrings(np.concatenate([o[6] for o in out]).astype(float),indices=np.repeat(np.arange(len(out)),[len(o[6]) for o in out])),1.4); ln=shapely.length(L)/4; lap('간추림',shapely.get_num_coordinates(L).sum())
keep=(A!=B)|(ln>25); u,inv=np.unique(np.concatenate([A[keep],B[keep]]),return_inverse=True); m=keep.sum(); X=X[u]; sig=sig[u]; A,B=inv[:m],inv[m:]; at,sp,lv,nm,L,ln=at[keep],sp[keep],lv[keep],nm[keep],L[keep],ln[keep]; uid=[q for q,k in zip(uid,keep) if k]; N=len(u)
# 높이
lev=np.where(lv!=0,lv,np.where(at&32,1,np.where(at&64,-1,0))); c=np.where(lev!=0)[0]; T=shapely.STRtree(L); p,q=T.query(L[c],predicate='crosses'); p=c[p]; m=(lev[p]!=lev[q])&(A[p]!=A[q])&(B[p]!=B[q])&(A[p]!=B[q])&(B[p]!=A[q]); p,q=p[m],q[m]; lap('엇갈림',len(p))
# 표시 없이 엇갈리는 찻길도 위아래로 나눈다(큰길을 위로)
c2=np.where((cl2:=at&15)<=7)[0]; T2=shapely.STRtree(L[c2]); p2,q2=T2.query(L[c2],predicate='crosses'); p2,q2=c2[p2],c2[q2]; m=(p2<q2)&(lev[p2]==lev[q2])&(A[p2]!=A[q2])&(B[p2]!=B[q2])&(A[p2]!=B[q2])&(B[p2]!=A[q2]); p2,q2=p2[m],q2[m]; sw=(cl2[q2]<cl2[p2])|((cl2[q2]==cl2[p2])&(ln[q2]>ln[p2])); p2,q2=np.where(sw,q2,p2),np.where(sw,p2,q2); lap('표시 없는 엇갈림',len(p2)); lev=lev.astype(float); up2=set(p2.tolist())
p=np.concatenate([p,p2]); q=np.concatenate([q,q2]); fo=np.concatenate([np.zeros(len(p)-len(p2),bool),np.ones(len(p2),bool)])
hm=np.zeros(len(A)); nh=np.zeros(N); Q=[]; pt=shapely.centroid(shapely.intersection(L[p],L[q])); 
for e,o,g,s,f_ in zip(p,q,pt,shapely.line_locate_point(L[p],pt)/4,fo):
    up=1 if f_ or lev[e]>lev[o] else -1
    if not f_ and lev[e]*up<0: continue
    if f_ and min(s,ln[e]-s,(so:=shapely.line_locate_point(L[o],g)/4),ln[o]-so)<20: continue # 갈림길 곁에서 스친 것은 엇갈림으로 보지 않는다
    h=6.*up if f_ else 6.*up*min(2,abs(lev[e])); 
    if abs(h)>abs(hm[e]): hm[e]=h
    for n,dd in((A[e],s),(B[e],ln[e]-s)):
        v=max(0,abs(h)-.07*dd)
        if v>.3 and v>abs(nh[n]): nh[n]=v*up; Q.append((-v,n))
heapq.heapify(Q); adj=collections.defaultdict(list)
for e in range(len(A)): 
    adj[A[e]].append((B[e],ln[e])); adj[B[e]].append((A[e],ln[e]))
while Q:
    v,n=heapq.heappop(Q); v=-v
    if v<abs(nh[n])-1e-6: continue
    for o,l in adj[n]:
        z=v-.07*l
        if z>.3 and z>abs(nh[o])+1e-6: nh[o]=z*np.sign(nh[n]); heapq.heappush(Q,(-z,o))
lap('높이 있는 점',(nh!=0).sum(),'구간',(hm!=0).sum())
# 이어진 덩어리
ok=(at&256)==0; f=ok; b=ok&((at&16)==0); I=np.concatenate([A[f],B[b]]); J=np.concatenate([B[f],A[b]]); g=coo_matrix((np.ones(len(I)),(I,J)),(N,N)); ns,sc=connected_components(g,True,'strong'); nw,wk=connected_components(g,False); cs=np.bincount(sc); mw=np.argmax(np.bincount(wk)); comp=np.zeros(N,int)
bs={}; 
for s in np.argsort(-cs):
    if cs[s]<8: break
    w=wk[np.argmax(sc==s)] if cs[s]>300 else None
    if w is None: break
    if w not in bs: bs[w]=s; print('  덩어리',cs[s],(X[np.argmax(sc==s)]/4).round())
comp[:]=1; comp[sc==bs[mw]]=0; k=2
for w,s in bs.items():
    if w!=mw: comp[sc==s]=k; k+=1
lap('본토',(comp==0).sum(),'들어갔다 못 나오는 점',(comp==1).sum(),'섬 묶음',k-2)
inv=[None]*len(names)
for a,i in names.items(): inv[i]=a
pickle.dump(dict(X=X,sig=sig,nh=nh,comp=comp,A=A,B=B,at=at,sp=sp,nm=nm,ln=ln,hm=hm,W=shapely.get_coordinates(L).astype(np.int32),nw=shapely.get_num_coordinates(L),names=inv,uid=uid),open(O+'g.pkl','wb'),4); print('클래스 km',np.bincount(at&15,ln/1000).round()); lap('끝')
