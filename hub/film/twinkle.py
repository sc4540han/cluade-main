# 연속한 세 장에서 가운데 장만 튀는 화소를 센다: python twinkle.py 폴더 시작 끝
import sys,numpy as np;from PIL import Image
d,a,b=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);I=[np.asarray(Image.open(f'{d}/{i:04d}.jpg').convert('L')).astype('f4') for i in range(a,b)]
sp=[];ch=[];acc=np.zeros_like(I[0])
for p,c,n in zip(I,I[1:],I[2:]):
    e=np.minimum(c-p,c-n); e=np.maximum(e,0); sp.append((e>25).mean()*1e4); acc+=e; ch.append(np.abs(c-p).mean())
print(d.split('/')[-1],'튀는 화소(만 개당)',round(float(np.mean(sp)),2),'최대',round(float(np.max(sp)),2),'밝은 화소(>235) %',round(float(np.mean([(x>235).mean() for x in I])*100),2))
Image.fromarray(np.clip(acc*2.5,0,255).astype('u1')).save(sys.argv[4]) if len(sys.argv)>4 else None
