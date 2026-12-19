import parselmouth, numpy as np, os, sys
def tpl(pts): return np.interp(np.linspace(0,1,10), np.linspace(0,1,len(pts)), pts)
TPL={1:tpl([5,5]),2:tpl([3,5]),3:tpl([2,1,1,4]),4:tpl([5,1])}
def contour(path):
    s=parselmouth.Sound(path); p=s.to_pitch(time_step=0.005,pitch_floor=70,pitch_ceiling=500)
    f=p.selected_array['frequency']; f=f[f>0]
    if len(f)<6: return None
    f=f[int(len(f)*.08):int(len(f)*.95)]
    return np.interp(np.linspace(0,1,10), np.linspace(0,1,len(f)), 12*np.log2(f))
for d in sys.argv[1:]:
    files=[f for f in os.listdir(d) if f.endswith('.wav')]
    cs={f:contour(f'{d}/{f}') for f in files}; cs={k:v for k,v in cs.items() if v is not None}
    allv=np.concatenate(list(cs.values())); lo,hi=np.percentile(allv,5),np.percentile(allv,95)
    ok=0; conf={}
    for f,c in cs.items():
        t=int(f[-5]); chao=1+4*(c-lo)/(hi-lo)
        dd={k:np.sqrt(np.mean((chao-TPL[k])**2)) for k in TPL}; g=min(dd,key=dd.get)
        ok+=g==t; conf[(t,g)]=conf.get((t,g),0)+1
    print(d, f'richtig {ok}/{len(cs)} = {100*ok/len(cs):.1f}%', {f'{a}->{b}':n for (a,b),n in sorted(conf.items()) if a!=b})
