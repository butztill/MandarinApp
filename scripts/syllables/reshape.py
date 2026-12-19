import parselmouth, numpy as np, os, json
from parselmouth.praat import call
mp=json.load(open('sylmap.json'))
bases=sorted({k[:-1] for k in mp})
def f0(snd):
    p=snd.to_pitch(time_step=0.005,pitch_floor=70,pitch_ceiling=500)
    t=p.xs(); f=p.selected_array['frequency']; v=f>0
    return t[v], f[v]
# Register der Sprecherin: Median der 1.-Ton-Silben = Stufe 5
hs=[]
for k in mp:
    if k.endswith('1'):
        t,f=f0(parselmouth.Sound(f'raw/{k}.wav'))
        if len(f): hs.append(np.median(f))
HI=float(np.median(hs)); RANGE=10.0  # Halbtöne zwischen Stufe 1 und 5
lvl=lambda L: HI*2**(-(5-L)*RANGE/4/12)
SHAPE={1:[(0,5),(1,4.9)], 2:[(0,3),(0.3,3.2),(1,5)], 3:[(0,2.2),(0.4,1),(0.62,1),(1,4)], 4:[(0,5),(0.12,5),(1,1.2)]}
DUR={1:1.3,2:1.3,3:1.6,4:1.15}
os.makedirs('syl',exist_ok=True)
print('Stufe 5 =',round(HI),'Hz, Stufe 1 =',round(lvl(1)),'Hz')
n=0
for b in bases:
    for tone in (1,2,3,4):
        src=f'{b}{tone}' if f'{b}{tone}' in mp else next((f'{b}{x}' for x in (1,4,2,3) if f'{b}{x}' in mp), None)
        snd=parselmouth.Sound(f'raw/{src}.wav')
        # Stille am Rand abschneiden
        a=snd.values[0]; thr=0.02*np.abs(a).max(); idx=np.where(np.abs(a)>thr)[0]
        s0=max(0,idx[0]/snd.sampling_frequency-0.03); s1=min(snd.duration,idx[-1]/snd.sampling_frequency+0.05)
        snd=snd.extract_part(from_time=s0,to_time=s1,preserve_times=False)
        t,f=f0(snd)
        if len(t)<4: print('kein Pitch',src); continue
        v0,v1=t[0],t[-1]
        man=call(snd,'To Manipulation',0.005,70,500)
        pt=call('Create PitchTier','p',0,snd.duration)
        for x,L in SHAPE[tone]: call(pt,'Add point',v0+x*(v1-v0),lvl(L))
        call([pt,man],'Replace pitch tier')
        dt=call('Create DurationTier','d',0,snd.duration)
        call(dt,'Add point',v0,DUR[tone]); call(dt,'Add point',v1,DUR[tone])
        call([dt,man],'Replace duration tier')
        out=call(man,'Get resynthesis (overlap-add)')
        call(out,'Scale peak',0.89)
        out.save(f'syl/{b}{tone}.wav','WAV'); n+=1
print('erzeugt',n)
