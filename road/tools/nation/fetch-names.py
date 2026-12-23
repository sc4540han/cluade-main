import sys; sys.argv=['x','names']; exec(open(__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/fetch.py').read().split("mode=sys.argv[1]")[0])
import pickle,collections
kr=pickle.load(open(O+'kr.pkl','rb')); P=max((shapely.wkb.loads(b) for c,b in kr if c=='land'),key=lambda p:p.area).buffer(.005); shapely.prepare(P)
def one(a):
    o=[]
    for F,g,n in groups(*a):
        T=F.read_row_group(g,columns=['country','subtype','class','names','geometry','population','admin_level','hierarchies']); m=pc.equal(T['country'],'KR').to_pylist(); K=[i for i,x in enumerate(m) if x]
        if K: o+=T.take(K).to_pylist()
    return o
acc=[]
with cf.ThreadPoolExecutor(12) as ex:
    for o in ex.map(one,f.files('divisions','division')): acc+=o
acc=[a for a in acc if P.contains(shapely.wkb.loads(a['geometry']))]
print(len(acc),collections.Counter((a['subtype'],a['class'],a['admin_level']) for a in acc)); 
for s in ('region','county','localadmin','locality','borough','neighborhood','macrohood'): print(s,[(a['names']['primary']) for a in acc if a['subtype']==s][:12])
pickle.dump([(a['subtype'],a['class'],a['names']['primary'],a['geometry'],a['population'],[(h['subtype'],h['name']) for h in (a['hierarchies'] or [[]])[0]]) for a in acc],open(O+'names.pkl','wb'))
