# 움직임을 보정한 깜박임: 앞뒤 장을 지금 자리로 옮겨 놓고, 그 둘보다 밝게 튀는 화소만 센다
import cv2,numpy as np,sys
cv2.setNumThreads(2)
def warp(a,ref):
    f=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST).calc(cv2.cvtColor(ref,cv2.COLOR_BGR2GRAY),cv2.cvtColor(a,cv2.COLOR_BGR2GRAY),None)
    h,w=f.shape[:2];gx,gy=np.meshgrid(np.arange(w,dtype='f4'),np.arange(h,dtype='f4'));return cv2.remap(a,gx+f[...,0],gy+f[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def score(get,ids,out=None):
    s=[];acc=0
    for i in ids:
        p,c,n=get(i-1),get(i),get(i+1);g=lambda x:cv2.cvtColor(x,cv2.COLOR_BGR2GRAY).astype('f4');P,N,Cc=g(warp(p,c)),g(warp(n,c)),g(c)
        e=np.maximum(np.minimum(Cc-P,Cc-N),0);s.append((e>14).mean()*1e4);acc=acc+e
    if out: cv2.imwrite(out,np.clip(acc*4,0,255).astype('u1'))
    return round(float(np.mean(s)),1)
if __name__=='__main__':
    for v in ('seq_v2','seq','seq_s'):
        r=[]
        for n,a in (('p1',100),('p2',100),('p4',60),('p5',100),('see',100),('ai',70),('ai2',60)):
            get=lambda i:cv2.resize(cv2.imread(f'{v}/{n}/{i:04d}.jpg'),(1920,1080)); r.append((n,score(get,range(a,a+12,2),f'map_{v}_{n}.png')))
        print(v,r)
