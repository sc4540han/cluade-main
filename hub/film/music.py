import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve
R=48000; B=.6; BAR=2.4; N=int(54*BAR*R); rng=np.random.default_rng(7)
bus={k:np.zeros((N+R*4,2)) for k in ('drum','bass','pad','lead','fx')}
hz=lambda m:440*2**((m-69)/12)
def flt(x,f,t='low',o=2): return sosfilt(butter(o,np.array(f)/(R/2),t,output='sos'),x,axis=0)
def put(b,t,x,g=1,pan=0):
    i=int(t*R); x=np.asarray(x); x=x if x.ndim==2 else np.stack([x*np.cos((pan+1)*np.pi/4),x*np.sin((pan+1)*np.pi/4)],1)*1.414; e=min(len(bus[b]),i+len(x)); bus[b][i:e]+=x[:e-i]*g
T=lambda d:np.arange(int(d*R))/R
def saw(f,t,n=24):
    y=np.zeros_like(t)
    for k in range(1,n):
        if f*k>15000: break
        y+=np.sin(2*np.pi*f*k*t+k*.7)/k
    return y*.6
# 소리
t=T(.42); kick=np.sin(2*np.pi*(48*t+ (150-48)*.028*(1-np.exp(-t/.028))))*np.exp(-t/.13)+.25*flt(rng.normal(size=len(t)),3000)*np.exp(-t/.004); kick=np.tanh(kick*1.7)*.8
t=T(.3); clap=flt(rng.normal(size=len(t)),[900,7000],'band')*(np.exp(-t/.075)+.7*np.exp(-np.abs(t-.012)/.004)+.6*np.exp(-np.abs(t-.024)/.004)); clap*=.42
t=T(.09); hat=flt(rng.normal(size=len(t)),7500,'high')*np.exp(-t/.018)*.4; t=T(.3); ohat=flt(rng.normal(size=len(t)),7000,'high')*np.exp(-t/.08)*.28
t=T(.05); tick=np.sin(2*np.pi*2400*t)*np.exp(-t/.007)*.35+flt(rng.normal(size=len(t)),5000,'high')*np.exp(-t/.004)*.2
def whoosh(d=.7,up=True):
    t=T(d); n=rng.normal(size=(len(t),2)); e=np.sin(np.pi*(t/d)**(1.7 if up else .6))**2; lo=flt(n,900); mi=flt(n,[900,3500],'band'); hi=flt(n,3500,'high'); k=(t/d)[:,None]; return (lo*(1-k)*.5+mi*.9*np.sin(np.pi*k)+hi*k*.5)*e[:,None]*.5
def impact():
    t=T(2.6); return np.stack([(np.sin(2*np.pi*(36*t+60*.05*(1-np.exp(-t/.05))))*np.exp(-t/.7)*.95+flt(rng.normal(size=len(t)),700)*np.exp(-t/.22)*.6+flt(rng.normal(size=len(t)),4000,'high')*np.exp(-t/.5)*.07)]*2,1)
def riser(d):
    t=T(d); k=t/d; n=rng.normal(size=(len(t),2)); a=flt(n,[1200,9000],'band')*(k[:,None]**2.4)*.4; f=hz(57)*2**(k*1); s=saw(1,np.cumsum(f)/R,10); return a+(flt(s,2500)*k**2.5*.2)[:,None]
def pluck(m,d=.5,br=1.):
    t=T(d); f=hz(m); y=sum(np.sin(2*np.pi*f*k*t)*np.exp(-t*(5+3.2*k)/br)/k**1.05 for k in range(1,9)); return y*np.clip(t/.003,0,1)*.32
def pad(ms,d,cut):
    t=T(d+.8); y=np.zeros((len(t),2))
    for m in ms:
        for dt,p in ((-.06,0),(.0,.5),(.07,1)): s=saw(hz(m+dt),t+rng.random(),16); y[:,0]+=s*(1-p); y[:,1]+=s*p
    e=np.clip(t/.25,0,1)*np.clip((d+.8-t)/.8,0,1); return flt(y,cut)*e[:,None]/len(ms)*.55
def bass(m,d):
    t=T(d); return (np.tanh(flt(saw(hz(m),t,14),620)*1.6)*.55+np.sin(2*np.pi*hz(m)*t)*.55)*np.clip(t/.005,0,1)*np.clip((d-t)/.03,0,1)
CH=[(57,60,64,67),(53,57,60,64),(48,55,60,64),(55,59,62,67)]; RT=[33,29,36,31]
at=lambda b:b*BAR
DROP=7; FULL=lambda b:7<=b<28 or 42<=b<46; HALF=lambda b:29<=b<42 or 49<=b<51
for b in range(54): # 화음
    c=CH[b%4] if b<52 else CH[2]; lv,cut=(.55,700) if b<5 else (.5,1100) if b<7 else (.75,2300) if b<24 else (.7,1700) if b<28 else (.6,900) if b<29 else (.62,1500) if b<40 else (.7,2100) if b<42 else (.82,2800) if b<46 else (.62,1200) if b<49 else (.7,1900); put('pad',at(b),pad(c,BAR,cut),lv)
for b in range(7):
    for k in range(8): put('drum',at(b)+k*B/2,tick,.8 if k%2==0 else .4,(-1)**k*.35)
    if b>=2:
        for k in (0,3,4,7): put('bass',at(b)+k*B/2,bass(33,.26),.55)
PT=[0,2,3,1,2,3,1,2,0,2,3,1,3,2,1,2]
for b in range(7,54):
    c=CH[b%4]; r=RT[b%4]; full,half=FULL(b),HALF(b); ligh=b in (8,23,27,45)
    if full:
        for k in range(4):
            if not (ligh and k==3): put('drum',at(b)+k*B,kick,1)
            if k%2: put('drum',at(b)+k*B,clap,.8)
            put('drum',at(b)+k*B+B/2,ohat,.55,.2)
            for q in (0,1,2,3): put('drum',at(b)+k*B+q*B/4,hat,[.35,.22,.45,.25][q],(-1)**q*.3)
        for k in range(8): put('bass',at(b)+k*B/2,bass(r+(12 if k in (3,6) else 0),B/2*.92),.8)
    if half: # 과정 설명: 가볍게
        for k in (0,2) if b<40 else (0,1,2,3): put('drum',at(b)+k*B,kick,.8)
        put('drum',at(b)+3*B,clap,.45) if b>=32 else None
        for q in range(8): put('drum',at(b)+q*B/2,hat,.4 if q%2 else .2,(-1)**q*.3)
        for k in (0,3,4,7): put('bass',at(b)+k*B/2,bass(r,B/2*.9),.62)
    if 46<=b<49:
        for k in range(8): put('drum',at(b)+k*B/2,tick,.45 if k%2==0 else .25,(-1)**k*.35)
    if b!=28:
        for k in range(16):
            if (b<12 or 29<=b<35 or b>=46) and k%2: continue
            n=c[PT[k]]+12+(12 if (k%8==6 and (16<=b<28 or 35<=b<46)) else 0); put('lead',at(b)+k*B/4,pluck(n,.6),.55 if full else .42 if b<51 else .32,np.sin(k*1.3)*.5)
MEL={42:[(0,76),(1.5,79),(2,76),(3,74)],43:[(0,72),(1.5,76),(2,72),(3,69)],44:[(0,72),(1.5,79),(2.5,76)],45:[(0,74),(1,71),(2,74),(3,79)],24:[(0,76),(1.5,74),(3,72)],25:[(0,72),(2,69)],26:[(0,72),(1.5,76),(3,79)],27:[(0,74),(2,71)],49:[(0,72),(1.5,76)],50:[(0,79),(2,74)],51:[(0,72),(1.5,76)],52:[(0,79)]}
for b,l in MEL.items():
    for k,m in l: put('lead',at(b)+k*B,pluck(m,1.6,3.2),.75,0)
put('fx',at(5),riser(at(7)-at(5)-.05),.75); put('fx',at(7),impact(),.95); put('fx',at(2),impact(),.4); put('fx',at(28),impact(),.7); put('fx',at(51),impact(),.8); put('fx',at(40.0),riser(2*BAR-.03),.5); put('fx',at(42),impact(),.7); put('fx',at(50),riser(BAR-.03),.4)
for b in (4,6,9,12,15,18,21,24,29,32,35,40,46,49): put('fx',at(b)-.42,whoosh(),.6)
t=T(.5); pop=np.sin(2*np.pi*(700*t+500*.02*(1-np.exp(-t/.02))))*np.exp(-t/.035)*.4
import json
for x in json.load(open('pops.json')): put('fx',x,pop,.45,.15)
# 섞기: 킥이 칠 때 다른 소리를 눌러 준다
sc=np.ones(N+R*4)
for b in [b for b in range(54) if FULL(b)]:
    for k in range(4): i=int((at(b)+k*B)*R); w=int(.34*R); sc[i:i+w]=np.minimum(sc[i:i+w],1-.62*np.exp(-np.arange(w)/(.1*R)))
L=bus['lead'].copy(); d=int(B*.75*R)
for n,g in ((1,.38),(2,.2),(3,.1)): q=np.zeros_like(L); q[d*n:]=bus['lead'][:-d*n][:,::-1 if n%2 else 1]; L+=flt(q,4200)*g
ir=rng.normal(size=(int(1.9*R),2))*np.exp(-T(1.9)/.42)[:,None]; ir=flt(flt(ir,250,'high'),6500); ir/=np.sqrt((ir**2).sum(0))
send=L*.35+bus['pad']*.25+bus['fx']*.25+bus['drum']*.05; rv=np.stack([fftconvolve(send[:,c],ir[:,c])[:len(send)] for c in (0,1)],1)
M=bus['drum']*.56+flt(bus['bass'],38,'high')*sc[:,None]*.3+flt(bus['pad'],160,'high')*sc[:,None]*.8+L*(sc[:,None]*.5+.5)*.85+bus['fx']*.7+rv*.42*(sc[:,None]*.6+.4)
M=M[:N]; f=np.ones(N); f[-int(1.8*R):]=np.linspace(1,0,int(1.8*R))**1.5; M=np.tanh(M*f[:,None]*1.15)*.9; sf.write('music.wav',M,R,subtype='PCM_24'); print(N/R,np.abs(M).max(),[round(float(np.sqrt((M[int(a*BAR*R):int(b*BAR*R)]**2).mean())),3) for a,b in ((0,2),(2,7),(7,24),(24,28),(28,29),(29,40),(40,42),(42,46),(46,49),(49,51),(51,54))])
