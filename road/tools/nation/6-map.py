# 전국 바탕 그림(엔진 좌표, 400 m 한 점): 고도 음영 + 간선도로. 휴전선 이북은 윤곽만 어둡게
import numpy as np,pickle,shapely,shapely.wkb,sys
from PIL import Image,ImageDraw
from pyproj import Transformer
O=__import__('os').environ.get('NATION_DIR','/tmp/nation')+'/all/'; dem=np.load(O+'dem.npy'); X0,Y0,W,H=-330000,-280000,630000,660000; w,h=W//400,H//400
im=Image.fromarray(dem); e=np.asarray(im.resize((w*2,h*2),Image.BILINEAR)).astype(float); gy,gx=np.gradient(np.clip(e,0,None)); sh=np.clip(.5+(gx*.7+gy*.7)/95,0,1)
tr=Transformer.from_crs(4326,'+proj=tmerc +lat_0=36.3 +lon_0=128 +ellps=GRS80 +units=m',always_xy=True); kr=[shapely.wkb.loads(b) for c,b in pickle.load(open(O+'kr.pkl','rb')) if c=='land'][0]
m=Image.new('L',(w*2,h*2),0); d=ImageDraw.Draw(m)
for p in kr.geoms: x,y=tr.transform(*np.array(p.exterior.coords).T); d.polygon([((a-X0)/200,(-b-Y0)/200) for a,b in zip(x,y)],fill=255)
land=np.asarray(m)>0; hi=e>1; o=np.zeros((h*2,w*2,3)); o[:]=[14,20,24]; o[hi&~land]=[20,26,30]; q=np.array([40,48,50])+(sh[land][:,None]-.5)*np.array([92,98,96])+np.clip(e[land]/1500,0,1)[:,None]*np.array([26,28,22]); o[land]=q
I=Image.fromarray(o.clip(0,255).astype(np.uint8)); d=ImageDraw.Draw(I); g=pickle.load(open(O+'g.pkl','rb')); W_=g['W'];nw=g['nw'];s=np.concatenate([[0],np.cumsum(nw)[:-1]]); cl=g['at']&15
for c,k,t in((1,(96,108,112),1),(0,(150,160,160),2)):
    for i in np.where((cl==c)&((g['at']&128)==0))[0]: p=W_[s[i]:s[i]+nw[i]]/4.; d.line([((a-X0)/200,(b-Y0)/200) for a,b in p],fill=k,width=t)
I=I.resize((w,h),Image.LANCZOS); I.save('assets/kr/map.jpg',quality=82); print(I.size)
