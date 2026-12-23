# 4단계: 가까운 칸을 한 파일로 묶는다(네 갈래로 나누며 LIM 이하가 될 때까지)
import os,sys,json,re,shutil
I,OUT=sys.argv[1:3]; LIM=1500000; shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT); idx={}; n=0; tot=0; mx=0
for kind in 'rb':
    T={}
    for f in os.listdir(I):
        m=re.match(kind+r'(-?\d+)_(-?\d+)\.txt$',f)
        if m: T[int(m[1]),int(m[2])]=os.path.getsize(f'{I}/{f}')
    def go(x,y,s,L):
        global n,tot,mx
        if not L: return
        z=sum(T[k] for k in L)
        if z>LIM and s>1:
            h=s//2
            for a in(0,1):
                for b in(0,1): go(x+a*h,y+b*h,h,[k for k in L if x+a*h<=k[0]<x+a*h+h and y+b*h<=k[1]<y+b*h+h])
            return
        L.sort(); open(f'{OUT}/{kind}{n}.txt','w').write('\n'.join(open(f'{I}/{kind}{a}_{b}.txt').read() for a,b in L)); 
        for i,(a,b) in enumerate(L): idx[f'{kind}{a}_{b}']=[n,i]
        n+=1; tot+=z; mx=max(mx,z)
    go(-64,-64,128,list(T))
[shutil.copy(f'{I}/{q}.txt',OUT) for q in('net','places','hw')]; json.dump(idx,open(OUT+'/index.json','w'),separators=(',',':')); print('파일',n,'MB',tot/2**20,'최대 KB',mx//1024)
