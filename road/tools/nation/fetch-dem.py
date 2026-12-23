# 전국 고도: 250 m 격자(엔진 좌표, y는 남쪽)
import numpy as np,concurrent.futures as cf,urllib.request,os
from PIL import Image
from pyproj import Transformer
D=__import__('os').environ.get('NATION_DIR','/tmp/nation')+'/tiles'; O=__import__('os').environ.get('NATION_DIR','/tmp/nation')+'/all/'; os.makedirs(D,exist_ok=True)
inv=Transformer.from_crs('+proj=tmerc +lat_0=36.3 +lon_0=128 +ellps=GRS80 +units=m',4326,always_xy=True); z=10
xs=np.arange(-330000,300000,250)+125; ys=np.arange(-280000,380000,250)+125; X,Y=np.meshgrid(xs,ys); lon,lat=inv.transform(X,-Y); n=2**z; u=(lon+180)/360*n; r=np.radians(lat); v=(1-np.log(np.tan(r)+1/np.cos(r))/np.pi)/2*n; I,J=u.astype(int),v.astype(int); K=sorted(set(zip(I.ravel(),J.ravel())))
def tile(k):
    f=f'{D}/{z}-{k[0]}-{k[1]}.png'
    if not os.path.exists(f): open(f,'wb').write(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{k[0]}/{k[1]}.png',timeout=40).read())
    a=np.asarray(Image.open(f).convert('RGB')).astype(np.float32); return a[...,0]*256+a[...,1]+a[...,2]/256-32768
with cf.ThreadPoolExecutor(24) as ex: T=dict(zip(K,ex.map(tile,K)))
H=np.zeros(X.shape,np.float32)
for (i,j),t in T.items(): m=(I==i)&(J==j); H[m]=t[((v[m]-j)*256).astype(int).clip(0,255),((u[m]-i)*256).astype(int).clip(0,255)]
np.save(O+'dem.npy',H); print(len(K),H.shape,H.min(),H.max())
