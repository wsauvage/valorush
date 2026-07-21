import random
from statistics import median, mean
STRATS={"prudent":(1.4,0.80),"equilibre":(2.9,0.50),"offensif":(8.0,0.25),"casse-cou":(40.0,0.10)}
MULT=[1.5,2,3,5,8,12,20,30,50,80,120,200,300,500]
# cout d'un evenement (% du solde) : moyenne ~9%, borne 0-20%
EVENT_COSTS=[0.0,0.05,0.08,0.10,0.12,0.15,0.20]

def play(comfort,cut,cfg,layers):
    cap=cfg["start"]; banked=0
    for r in range(cfg["rounds"]):
        melt=cfg["melt"][r]; F=cfg["faillite"][r]; U=cfg["urssaf"][r]
        deck=(["F"]*F)+(["U"]*U)+["C"]*(cfg["env"]-F-U); random.shuffle(deck)
        target=comfort*cap; i=0; k=0; dead=False
        for _ in range(cfg["round_secs"]):
            cap-=melt
            if cap<=0: dead=True; break
            if cap>=target: break
            if i>=len(deck): break
            c=deck[i]; i+=1
            if c=="C": cap*=MULT[min(k,len(MULT)-1)]; k+=1
            elif c=="U":
                cap*=0.5
                if random.random()<cut: break
            elif c=="F": dead=True; break
        if dead: return (False,banked)
        # ---- phase d'allocation (sauf apres la derniere manche) ----
        if r<cfg["rounds"]-1:
            if layers:
                # 1) evenement (3 events sur les manches 1-3) : ponction % du solde
                cap*= (1 - random.choice(EVENT_COSTS))
                if cap<=0: return (False,banked)
                # 2) boutique : achat dans ~50% des cas, -15% du solde (benefice ignore = prudent)
                if random.random()<0.5: cap*=0.85
            # 3) banque du surplus au-dessus d'un buffer de survie
            nxt=cfg["melt"][r+1]
            buf=nxt*12+cfg["start"]*0.5
            tb=max(0,cap-buf); banked+=tb; cap-=tb
            # 4) rendement bancaire +10%
            if layers: banked*=1.10
    return (True,cap+banked)

def run(tag,cfg,layers,N=50000):
    print(f"### {tag}")
    print(f"    {'profil':<11}{'survie%':>9}{'sc_med':>12}{'sc_p90':>12}")
    for s,(comfort,cut) in STRATS.items():
        res=[play(comfort,cut,cfg,layers) for _ in range(N)]
        surv=sum(a for a,_ in res)/N
        sc=sorted(sc for _,sc in res)
        print(f"    {s:<11}{100*surv:>8.1f}%{median(sc):>12,.0f}{sc[int(0.9*N)]:>12,.0f}")
    print()

M16=dict(start=10000,rounds=4,round_secs=30,env=16,melt=[250,400,550,700],faillite=[1,1,1,1],urssaf=[1,2,2,3])
run("SOCLE SEUL (rappel)", M16, layers=False)
run("SOCLE + COUCHES (events + boutique + rendement)", M16, layers=True)

# versions re-adoucies pour compenser la ponction des couches
Ma=dict(start=10000,rounds=4,round_secs=30,env=16,melt=[200,300,450,600],faillite=[1,1,1,1],urssaf=[1,1,2,2])
run("RE-ADOUCI 1 : fonte 200/300/450/600, urssaf 1/1/2/2 + couches", Ma, layers=True)
Mb=dict(start=12000,rounds=4,round_secs=30,env=16,melt=[200,300,450,600],faillite=[1,1,1,1],urssaf=[1,1,2,2])
run("RE-ADOUCI 2 : start 12000 + fonte douce + couches", Mb, layers=True)
