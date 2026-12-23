# 지명 찾기 파일: 시군구, 읍면동, 마을, 역, 터미널
import pickle,sys,re,numpy as np,shapely,zlib,base64
sys.argv=[sys.argv[0],sys.argv[1]]; exec(open(__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/3-tiles.py').read().split("def rings")[0].replace("OUT=sys.argv[1]","OUT=sys.argv[1]"))
from pyproj import Transformer; tr=Transformer.from_crs(4326,'+proj=tmerc +lat_0=36.3 +lon_0=128 +ellps=GRS80 +units=m',always_xy=True)
SH={'서울특별시':'서울','부산광역시':'부산','대구광역시':'대구','인천광역시':'인천','광주광역시':'광주','대전광역시':'대전','울산광역시':'울산','세종특별자치시':'세종','경기도':'경기','강원특별자치도':'강원','충청북도':'충북','충청남도':'충남','전북특별자치도':'전북','전라남도':'전남','경상북도':'경북','경상남도':'경남','제주특별자치도':'제주','전남광주통합특별시':'전남광주'}
R=[]; cty=[]
for st,cl,nm,g,pop,h in pickle.load(open(O+'names.pkl','rb')):
    if not nm or not re.search('[가-힣]',nm) or st=='country': continue
    d=dict(h[1:-1] if len(h)>2 else []); p=[SH.get(d.get('region'),d.get('region') or ''),d.get('county') or '']; c=shapely.from_wkb(g); x,y=tr.transform(c.x,c.y); k={'region':0,'county':1,'macrohood':1}.get(st,2 if cl in('town','city') or re.search('(읍|면|동)$',nm) else 3); par=' '.join(q for q in p if q and q!=nm)
    if st in('locality',) and d.get('locality') and d['locality']!=nm and k==3: par+=' '+d['locality']
    R.append((k,SH.get(nm,nm),par.strip(),x,-y)); 
    if st=='county': cty.append((x,-y,par,nm))
from scipy.spatial import cKDTree
near=cKDTree([(r[3],r[4]) for r in R if r[0]==2]); pl=[r for r in R if r[0]==2]
seen=[]
for st,cl,nm,g in pickle.load(open(O+'stn.pkl','rb')):
    if not re.search('[가-힣]',nm): continue
    c=shapely.centroid(shapely.from_wkb(g)); x,y=tr.transform(c.x,c.y); y=-y; k=4 if 'railway' in cl or 'subway' in cl else 5
    if k==4: nm=re.sub(r'\s*\(.*?\)','',nm); nm=nm if nm.endswith('역') else nm+'역'
    if any(s[0]==nm and abs(s[1]-x)+abs(s[2]-y)<900 for s in seen): continue
    seen.append((nm,x,y)); d,i=near.query([x,y]); par=' '.join(pl[i][2].split()[:2]) if d<9000 else ''; R.append((k,nm,par,x,y))
R.sort(key=lambda r:(r[0]>1,int(r[3]//20000),r[4])); par=sorted({r[2] for r in R}); pi={p:i for i,p in enumerate(par)}
z=put('places',sec('\n'.join(r[1] for r in R).encode(),bytes(r[0] for r in R),vi(D([pi[r[2]] for r in R])),'\n'.join(par).encode(),vi(D(np.round([r[3]/10 for r in R]))),vi(D(np.round([r[4]/10 for r in R]))))); print(len(R),'곳',z//1024,'KB',[r for r in R if r[1] in('강남역','해운대역','남해읍','광화문역')][:6],[r for r in R if r[0]==0])
