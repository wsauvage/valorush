"""
Simulation dediee - version ENTREPRENEUR, composition F (validee).
12 enveloppes/manche : Faillite 1/1/1, URSSAF 1/2/2, Mystere 1/1/1, Contrat 9/8/8.
"""
import random
from statistics import median, mean, pstdev

# -------------------- CONFIG (composition F) --------------------
CFG = dict(
    start_counter = 30,
    round_secs    = 30,
    melt          = [1, 2, 3],
    cups          = 12,
    faillite      = [1, 1, 1],   # -> compteur a 0, elimine
    urssaf        = [1, 2, 2],   # -> x0.5 (perd la moitie), survit
    myst          = [1, 1, 1],   # -> gain variable moyenne 1.5, peut etre mauvais
    contrat_mult  = 1.5,
    urssaf_mult   = 0.5,
)
# Mystere : moyenne 1.5, ~8% faillite / ~12% urssaf (risque proche d'une carte normale)
def draw_mystery():
    r = random.random()
    if r < 0.08:  return 0.0          # faillite
    if r < 0.20:  return 0.5          # urssaf
    return random.choice([1.4,1.6,1.8,2.0,2.2])   # gains (moyenne 1.8)
# verif moyenne mystere : 0.08*0 + 0.12*0.5 + 0.80*1.8 = 1.5

# Profils : (seuil de confort avant STOP, prob de couper ses pertes apres une URSSAF)
STRATS = {
    "prudent"  : (1.25, 0.80),
    "equilibre": (1.80, 0.50),
    "offensif" : (2.60, 0.25),
    "casse-cou": (4.00, 0.10),
}

def build_deck(r):
    d = ["F"]*CFG["faillite"][r] + ["U"]*CFG["urssaf"][r] + ["M"]*CFG["myst"][r]
    d += ["C"]*(CFG["cups"] - len(d))
    random.shuffle(d)
    return d

def play_round(entry, r, comfort, cut):
    melt = CFG["melt"][r]
    deck = build_deck(r)
    target, c, i = comfort*entry, entry, 0
    while True:
        c -= melt
        if c <= 0: return (False, 0, "fonte")
        if c >= target: return (True, c, None)
        if i >= len(deck): return (True, c, None)
        card = deck[i]; i += 1
        if card == "C":
            c *= CFG["contrat_mult"]
        elif card == "F":
            return (False, 0, "faillite")
        elif card == "U":
            c *= CFG["urssaf_mult"]
            if random.random() < cut: return (True, c, None)   # coupe ses pertes
        elif card == "M":
            m = draw_mystery()
            if m == 0.0: return (False, 0, "faillite")
            c *= m
            if m == 0.5 and random.random() < cut: return (True, c, None)

def play_game(comfort, cut):
    c = CFG["start_counter"]; banked = 0; per_round_deaths = [0,0,0]
    for r in range(3):
        alive, endc, cause = play_round(c, r, comfort, cut)
        if not alive:
            return dict(alive=False, dead_round=r+1, cause=cause, score=banked)
        nxt = CFG["melt"][r+1] if r < 2 else 0
        buf = nxt*8 + CFG["start_counter"]*0.4
        tb = max(0, endc-buf); banked += tb; c = endc-tb
    return dict(alive=True, dead_round=None, cause=None, score=c+banked)

def ev_first_open(r):
    cups=CFG["cups"]; f=CFG["faillite"][r]; u=CFG["urssaf"][r]; m=CFG["myst"][r]
    cc=cups-f-u-m
    return (cc*1.5 + u*0.5 + f*0 + m*1.5)/cups

N = 60000
print("Composition F | EV du 1er open par manche :", [round(ev_first_open(r),2) for r in range(3)])
print(f"(N={N} parties par profil)\n")
print(f"{'profil':<11}{'survie%':>9}{'mortM1':>8}{'mortM2':>8}{'mortM3':>8}{'%faillite':>11}{'%fonte':>9}{'sc_med':>8}{'sc_moy':>8}{'sc_p90':>8}")
for s,(comfort,cut) in STRATS.items():
    g=[play_game(comfort,cut) for _ in range(N)]
    surv=sum(x['alive'] for x in g)/N
    e=[0,0,0]; nf=0; nm=0
    for x in g:
        if not x['alive']:
            e[x['dead_round']-1]+=1
            if x['cause']=='faillite': nf+=1
            else: nm+=1
    deaths=nf+nm
    sc=sorted(x['score'] for x in g)
    pf = 100*nf/deaths if deaths else 0
    pm = 100*nm/deaths if deaths else 0
    print(f"{s:<11}{100*surv:>8.1f}%{100*e[0]/N:>7.1f}%{100*e[1]/N:>7.1f}%{100*e[2]/N:>7.1f}%"
          f"{pf:>10.0f}%{pm:>8.0f}%{median(sc):>8.0f}{mean(sc):>8.0f}{sc[int(0.9*N)]:>8.0f}")

# stabilite : 3 tirages independants de la survie du prudent
print("\nStabilite (survie prudent sur 3 tirages independants) :", end=" ")
for _ in range(3):
    g=[play_game(*STRATS["prudent"]) for _ in range(20000)]
    print(f"{100*sum(x['alive'] for x in g)/20000:.1f}%", end="  ")
print()
