import sys; sys.argv=['x','bcount']; exec(open(__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/fetch.py').read().split("mode=sys.argv[1]")[0])
import pickle
J=[]
def one(a):
    r=[(g,n,F.metadata.row_group(g).total_byte_size) for F,g,n in groups(*a)]; return a,r
with cf.ThreadPoolExecutor(32) as ex:
    for a,r in ex.map(one,f.files('buildings','building')):
        if r: J.append((a,r)); print(a[0][-40:],len(r),sum(x[1] for x in r),sum(x[2] for x in r)//2**20,'MB',flush=True)
pickle.dump(J,open(O+'bjobs.pkl','wb')); print(sum(x[1] for a,r in J for x in r))
