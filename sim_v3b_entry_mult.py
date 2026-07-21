# Oracle v3b — multiplicateur indexé sur l'ENTRÉE de trimestre (décision playtest 21/07/2026).
# Le contrat n°k amène la valorisation du trimestre à ×M_k de l'entrée : gain additif
# (M_k − M_{k−1}) × entrée. Remplace la composition du §3/§13 qui explosait (×360 en 5 contrats).
# Compare 3 courbes candidates, avec les couches v3 (événements + boutique + rendement).

import random
from statistics import median

# (enveloppes visées par manche, proba de couper après une URSSAF). La survie ne dépend
# que du nombre d'ouvertures (Faillite fixe 1/16) : c'est le bon invariant comportemental.
STRATS = {
    "prudent": (2, 0.80),
    "equilibre": (4, 0.50),
    "offensif": (6, 0.25),
    "casse-cou": (9, 0.10),
    "pousse-tout": (16, 0.0),   # l'exploit du playtest : ouvrir tant que ça respire
}
EVENT_COSTS = [0.0, 0.05, 0.08, 0.10, 0.12, 0.15, 0.20]

CURVES = {
    "K1 plafond 50":   [1.5, 2, 3, 5, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 50],
    "K2 plafond 100":  [1.5, 2, 3, 5, 8, 12, 17, 23, 30, 38, 47, 57, 68, 80, 90, 100],
    "K3 douce 45":     [1.5, 2, 3, 4, 6, 8, 10, 13, 16, 20, 24, 28, 32, 36, 40, 45],
}

CFG = dict(start=10000, rounds=4, round_secs=30, env=16,
           melt=[250, 400, 550, 700], faillite=[1, 1, 1, 1], urssaf=[1, 2, 2, 3])


def delta(curve, k):
    if k < len(curve):
        return curve[k] - (1 if k == 0 else curve[k - 1])
    return curve[-1] - curve[-2]


# layers : "none" (socle), "bank" (rendement seul), "events" (événements §9 + rendement —
# état moteur post-lot 3), "full" (v3 complet avec boutique)
def play(opens_target, cut, curve, layers="full"):
    cap = CFG["start"]; banked = 0
    t1_stop = None
    for r in range(CFG["rounds"]):
        melt = CFG["melt"][r]; F = CFG["faillite"][r]; U = CFG["urssaf"][r]
        deck = (["F"] * F) + (["U"] * U) + ["C"] * (CFG["env"] - F - U)
        random.shuffle(deck)
        entry = cap; i = 0; k = 0; dead = False
        for _ in range(CFG["round_secs"]):
            cap -= melt
            if cap <= 0: dead = True; break
            if i >= opens_target: break
            if i >= len(deck): break
            c = deck[i]; i += 1
            if c == "C":
                cap += delta(curve, k) * entry; k += 1
            elif c == "U":
                cap *= 0.5
                if random.random() < cut: break
            else:
                dead = True; break
        if r == 0 and not dead: t1_stop = cap
        if dead: return (False, banked, t1_stop)
        if r < CFG["rounds"] - 1:
            if layers in ("events", "full"):
                cap *= 1 - random.choice(EVENT_COSTS)
                if cap <= 0: return (False, banked, t1_stop)
            if layers == "full" and random.random() < 0.5:
                cap *= 0.85
            nxt = CFG["melt"][r + 1]
            buf = nxt * 12 + CFG["start"] * 0.5
            tb = max(0, cap - buf); banked += tb; cap -= tb
            if layers in ("bank", "events", "full"): banked *= 1.10
    return (True, cap + banked, t1_stop)


N = 30000
K1 = CURVES["K1 plafond 50"]
for tag, layers in [("K1 SOCLE SEUL", "none"), ("K1 + RENDEMENT BANCAIRE (état lot 2)", "bank"),
                    ("K1 + ÉVÉNEMENTS §9 + RENDEMENT (état lot 3)", "events"),
                    ("K1 + COUCHES COMPLÈTES (cible lot 4)", "full")]:
    print(f"### {tag}")
    print(f"    {'profil':<11}{'survie%':>9}{'sc_med':>11}{'sc_p90':>11}{'T1_med':>11}")
    for s, (opens_target, cut) in STRATS.items():
        res = [play(opens_target, cut, K1, layers) for _ in range(N)]
        surv = sum(a for a, _, _ in res) / N
        sc = sorted(x for _, x, _ in res)
        t1 = sorted(t for _, _, t in res if t is not None)
        print(f"    {s:<11}{100*surv:>8.1f}%{median(sc):>11,.0f}{sc[int(0.9*N)]:>11,.0f}"
              f"{(median(t1) if t1 else 0):>11,.0f}")
    print()
