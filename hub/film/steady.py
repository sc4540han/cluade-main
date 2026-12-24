# 깜박임 안정화: python steady.py 원본폴더 결과폴더 장면...  앞뒤 장이 서로 같은 곳만 섞어서 잔상이 생기지 않는다
import cv2,numpy as np,sys,os,glob,shutil
from flick import warp
src,dst=sys.argv[1:3]
for n in sys.argv[3:]:
    F=sorted(glob.glob(f'{src}/{n}/*.jpg'));os.makedirs(f'{dst}/{n}',exist_ok=True);shutil.copy(f'{src}/{n}.json',f'{dst}/{n}.json');I={}
    def get(i):
        if i not in I: I[i]=cv2.imread(F[i])
        return I[i]
    for i in range(len(F)):
        c=get(i)
        if 0<i<len(F)-1:
            P,N,C=warp(get(i-1),c).astype('f4'),warp(get(i+1),c).astype('f4'),c.astype('f4');d=np.abs(P-N).max(2);w=np.exp(-(d/22)**2);w=cv2.GaussianBlur(w,(0,0),1.0)[...,None]
            lo,hi=np.minimum(P,N),np.maximum(P,N);K=np.clip(C,lo-3,hi+3);r=C*(1-w)+(K*.45+(P+N)*.275)*w;c=np.clip(r+.5,0,255).astype('u1')
        cv2.imwrite(f'{dst}/{n}/{i:04d}.jpg',c,[cv2.IMWRITE_JPEG_QUALITY,96]);I.pop(i-1,None)
    print(n,len(F),flush=True)
