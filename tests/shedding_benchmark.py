#!/usr/bin/env python3
"""DFG 2D-2 vortex-shedding benchmark (Schafer & Turek 1996), Re = 100.

Runs the "shedding" preset with BDF2 on one or more meshes and compares the Strouhal number
and the lift/drag amplitudes with the reference values; writes results/shedding_table.tex.

    python3 tests/shedding_benchmark.py                 # default two meshes (~10-20 min)
    python3 tests/shedding_benchmark.py 0.025:0.006     # h_global:h_cylinder pairs
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from fem2d import presets            # noqa: E402
from fem2d.case import Case          # noqa: E402
from fem2d.solver import U_, V_      # noqa: E402

REF = dict(St=0.2995, CL=1.0, CD=3.2299)
U_MEAN, D = 1.0, 0.1


def run(h, hc, dt=0.01, t_end=12.0):
    P = presets.get("shedding")
    P["sketch"]["entities"][4]["h"] = hc
    case = Case(P["sketch"], h, P["physics"])
    s, N = case.solver, case.solver.N
    cyl = np.array([nd for nd, o in case.V_owner.items() if o == 4])
    frames = case.solve_transient(dt, t_end, save_every=1, log=lambda *a: None)
    t, cl, cd = [], [], []
    for tk, U in frames[1:]:
        R = s.residual(U)        # quasi-steady reaction (inertia of the cylinder cells neglected)
        t.append(tk)
        cd.append(-2 * R[U_ * N + cyl].sum() / (U_MEAN ** 2 * D))
        cl.append(-2 * R[V_ * N + cyl].sum() / (U_MEAN ** 2 * D))
    t, cl, cd = map(np.array, (t, cl, cd))
    m = t > 2 * t_end / 3                                # fully developed periodic regime
    up = np.where((cl[m][:-1] < 0) & (cl[m][1:] >= 0))[0]
    tz = t[m][up] - cl[m][up] * dt / (cl[m][up + 1] - cl[m][up])   # interpolated crossings
    St = D / U_MEAN / np.mean(np.diff(tz))
    return dict(h=h, hc=hc, nodes=N, St=St, CL=cl[m].max(), CD=cd[m].max())


if __name__ == "__main__":
    pairs = [tuple(map(float, a.split(":"))) for a in sys.argv[1:]] or [(0.025, 0.006), (0.015, 0.003)]
    rows = []
    for h, hc in pairs:
        r = run(h, hc)
        rows.append(r)
        print(f"h={h} h_cyl={hc} nodes={r['nodes']}  St={r['St']:.4f} ({REF['St']})  "
              f"CL_max={r['CL']:.3f} ({REF['CL']})  CD_max={r['CD']:.3f} ({REF['CD']})")
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "results", "shedding_table.tex")
    L = [r"\begin{tabular}{lrrrr}\toprule DFG 2D-2 ($Re=100$, BDF2, $\Delta t=0.01$) & nodes & $St$ & $C_{L,\max}$ & $C_{D,\max}$\\ \midrule"]
    for r in rows:
        L.append(f"$h={r['h']}$, $h_{{\\rm cyl}}={r['hc']}$ & {r['nodes']} & {r['St']:.4f} & {r['CL']:.3f} & {r['CD']:.3f}\\\\")
    L.append(f"Reference (Sch\\\"afer \\& Turek 1996) & & {REF['St']} & {REF['CL']} & {REF['CD']}\\\\ \\bottomrule\\end{{tabular}}")
    with open(out, "w") as f:
        f.write("\n".join(L))
