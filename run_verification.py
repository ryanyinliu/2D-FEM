#!/usr/bin/env python3
"""Run every simulation and physics check; write figures, results/results.json and
results/summary.tex (included by docs/fem2d_cells.tex).

    python3 run_verification.py            # full suite (a few minutes)
    python3 run_verification.py --quick    # coarser meshes, skips Ra=1e6
"""
import argparse
import json
import time

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from fem2d import Mesh, Problem, Solver, post, cells
from fem2d.benchmarks import GHIA_Y, GHIA_U, GHIA_X, GHIA_V, GHIA_PSI_MIN, DVD
from fem2d.element import Geometry, stiffness_closed_form, mass_closed_form
from fem2d.solver import T_

OUT = "results"
RESULTS, CHECKS = {}, []
plt.rcParams.update({"font.size": 9, "figure.dpi": 150, "savefig.bbox": "tight"})
WALLS_NOSLIP = [("bottom", (0, 0)), ("left", (0, 0)), ("right", (0, 0))]


def check(name, value, ok, detail="", info=False):
    """Record a check.  info=True -> reported but not pass/fail (physically ill-posed metric)."""
    CHECKS.append(dict(name=name, value=float(value), passed=None if info else bool(ok), detail=detail))
    tag = "INFO" if info else ("PASS" if ok else "FAIL")
    print(f"  [{tag}] {name}: {value:.4g} {detail}")


# ---------------------------------------------------------------- 1. elements & cells
def test_elements_and_cells():
    print("1. Element matrices and middle/wall/corner cell stencils")
    m = Mesh(3, 2, Lx=0.9, Ly=0.5)
    geo = Geometry(m)
    Ke = np.einsum("eg,ega,egb->eab", geo.wd, geo.dNdx, geo.dNdx) + \
        np.einsum("eg,ega,egb->eab", geo.wd, geo.dNdy, geo.dNdy)
    Me = np.einsum("eg,ga,gb->eab", geo.wd, geo.N, geo.N)
    eK = max(abs(Ke[e] - stiffness_closed_form(m.dx[e], m.dy[e])).max() for e in range(m.ne))
    eM = max(abs(Me[e] - mass_closed_form(m.dx[e], m.dy[e])).max() for e in range(m.ne))
    check("element K^e vs closed form", eK, eK < 1e-12)
    check("element M^e vs closed form", eM, eM < 1e-12)

    # assemble operators on a uniform mesh and read the rows of each cell kind
    h, n = 0.125, 8
    m = Mesh(n, n, Lx=n * h, Ly=n * h)
    geo = Geometry(m)
    NN = np.broadcast_to(geo.N, geo.dNdx.shape)
    E = lambda a, b: np.einsum("eg,ega,egb->eab", geo.wd, a, b)
    ops = {"stiffness K": E(geo.dNdx, geo.dNdx) + E(geo.dNdy, geo.dNdy), "mass M": E(NN, NN),
           "advection Cx": E(NN, geo.dNdx), "advection Cy": E(NN, geo.dNdy),
           "gradient Gx": E(geo.dNdx, NN), "gradient Gy": E(geo.dNdy, NN)}
    import scipy.sparse as sp
    reps = {"middle_cell": (4, 4), "wall_cell": (4, 0), "corner_cell": (0, 0)}
    worst = 0.0
    for name, Ae in ops.items():
        r = m.conn[:, :, None].repeat(4, 2).ravel(); c = m.conn[:, None, :].repeat(4, 1).ravel()
        G = sp.coo_matrix((Ae.ravel(), (r, c)), shape=(m.nn, m.nn)).tocsr()
        for cell, (i, j) in reps.items():
            assert m.cell_type[m.node(i, j)] == cell
            row = G[m.node(i, j)].toarray().ravel()
            st = cells.stencil(name, cell, h)
            ref = np.zeros(m.nn)
            for (di, dj), val in st.items():
                ref[m.node(i + di, j + dj)] = val
            worst = max(worst, abs(row - ref).max())
    check("assembled rows == cell stencils (6 operators x 3 cells)", worst, worst < 1e-12)
    rs = {c: sum(cells.stencil("mass M", c, h).values()) / h**2 for c in reps}
    check("mass row sums (middle,wall,corner)=(1,1/2,1/4) h^2",
          abs(rs["middle_cell"] - 1) + abs(rs["wall_cell"] - .5) + abs(rs["corner_cell"] - .25),
          abs(rs["middle_cell"] - 1) + abs(rs["wall_cell"] - .5) + abs(rs["corner_cell"] - .25) < 1e-14)
    cnt = {c: int(np.sum(m.cell_type == c)) for c in reps}
    check("cell counts (n-1)^2, 4(n-1), 4", 0,
          cnt == {"middle_cell": (n - 1) ** 2, "wall_cell": 4 * (n - 1), "corner_cell": 4},
          str(cnt))
    RESULTS["cell_counts_8x8"] = cnt


# ------------------------------------------------------------------- 2. patch test
def test_conduction_patch():
    print("2. Patch test: pure conduction, linear temperature reproduced exactly")
    m = Mesh(16, 12, grading=0.6)
    pb = Problem(nu=0.71, alpha=1.0, beta=0.0, velocity_bc=WALLS_NOSLIP + [("top", (0, 0))],
                 temperature_bc=[("left", 1.0), ("right", 0.0)])
    s = Solver(m, pb)
    s.solve_steady()
    err = abs(s.fields()["T"] - (1 - m.X)).max()
    R = post.reactions(s)
    nu_h = post.wall_heat(s, "left", R)
    check("max |T_h - (1-x)|", err, err < 1e-10)
    check("Nu (conduction) - 1", nu_h - 1, abs(nu_h - 1) < 1e-10)
    vel = abs(s.U[:2 * s.N]).max()
    check("|u| for Ra=0 (no spurious flow)", vel, vel < 1e-12)


# ------------------------------------------------------------- 3. convergence (MMS)
def mms_energy(n):
    pi = np.pi
    vel = lambda x, y: (np.sin(pi * x) * np.cos(pi * y), -np.cos(pi * x) * np.sin(pi * y))
    al = 0.1
    Tex = lambda x, y: (np.sin(pi * x) * np.sin(pi * y) + x * y,
                        pi * np.cos(pi * x) * np.sin(pi * y) + y,
                        pi * np.sin(pi * x) * np.cos(pi * y) + x)

    def Q(x, y):
        u, v = vel(x, y)
        _, tx, ty = Tex(x, y)
        return u * tx + v * ty + al * 2 * pi ** 2 * np.sin(pi * x) * np.sin(pi * y)
    pb = Problem(nu=1, alpha=al, solve_flow=False, prescribed_velocity=vel, heat_source=Q,
                 temperature_bc_fn=lambda x, y: Tex(x, y)[0])
    s = Solver(Mesh(n, n), pb)
    s.solve_steady()
    return post.l2_errors(s, Tex, "T")


def mms_navier_stokes(n, nu=0.05):
    pi, S, C = np.pi, np.sin, np.cos

    def ex(x, y):
        u = pi * S(pi * x) ** 2 * S(2 * pi * y)
        v = -pi * S(2 * pi * x) * S(pi * y) ** 2
        ux, uy = pi ** 2 * S(2 * pi * x) * S(2 * pi * y), 2 * pi ** 2 * S(pi * x) ** 2 * C(2 * pi * y)
        vx, vy = -2 * pi ** 2 * C(2 * pi * x) * S(pi * y) ** 2, -pi ** 2 * S(2 * pi * x) * S(2 * pi * y)
        p, px, py = C(pi * x) * C(pi * y), -pi * S(pi * x) * C(pi * y), -pi * C(pi * x) * S(pi * y)
        lu = 2 * pi ** 3 * S(2 * pi * y) * (2 * C(2 * pi * x) - 1)
        lv = -2 * pi ** 3 * S(2 * pi * x) * (2 * C(2 * pi * y) - 1)
        return u, v, ux, uy, vx, vy, p, px, py, lu, lv

    def force(x, y):
        u, v, ux, uy, vx, vy, p, px, py, lu, lv = ex(x, y)
        return u * ux + v * uy - nu * lu + px, u * vx + v * vy - nu * lv + py
    pb = Problem(nu=nu, alpha=1.0, body_force=force, pressure_pin=(0, 1.0),
                 velocity_bc_fn=lambda x, y: ex(x, y)[:2], temperature_bc=[("left", 0.0)])
    s = Solver(Mesh(n, n), pb)
    s.solve_steady()
    eu = post.l2_errors(s, lambda x, y: (ex(x, y)[0], ex(x, y)[2], ex(x, y)[3]), "u")
    ev = post.l2_errors(s, lambda x, y: (ex(x, y)[1], ex(x, y)[4], ex(x, y)[5]), "v")
    ep = post.l2_errors(s, lambda x, y: (ex(x, y)[6], ex(x, y)[7], ex(x, y)[8]), "p")
    return np.hypot(eu[0], ev[0]), np.hypot(eu[1], ev[1]), ep[0]


def test_convergence(ns):
    print("3. Mesh convergence with manufactured solutions")
    hs = 1.0 / np.array(ns)
    eT = np.array([mms_energy(n) for n in ns])
    eF = np.array([mms_navier_stokes(n) for n in ns])
    rate = lambda e: np.polyfit(np.log(hs[-3:]), np.log(e[-3:]), 1)[0]
    r = dict(T_L2=rate(eT[:, 0]), T_H1=rate(eT[:, 1]), u_L2=rate(eF[:, 0]),
             u_H1=rate(eF[:, 1]), p_L2=rate(eF[:, 2]))
    check("energy eq. L2 order", r["T_L2"], r["T_L2"] > 1.85)
    check("energy eq. H1 order", r["T_H1"], r["T_H1"] > 0.9)
    check("Navier-Stokes velocity L2 order", r["u_L2"], r["u_L2"] > 1.85)
    check("Navier-Stokes velocity H1 order", r["u_H1"], r["u_H1"] > 0.9)
    check("Navier-Stokes pressure L2 order", r["p_L2"], r["p_L2"] > 1.0)
    RESULTS["convergence"] = dict(h=hs.tolist(), T=eT.tolist(), flow=eF.tolist(), rates=r)
    fig, ax = plt.subplots(1, 2, figsize=(7.2, 3))
    ax[0].loglog(hs, eT[:, 0], "o-", label=r"$\|T-T_h\|_{L^2}$")
    ax[0].loglog(hs, eT[:, 1], "s-", label=r"$|T-T_h|_{H^1}$")
    ax[1].loglog(hs, eF[:, 0], "o-", label=r"$\|\mathbf{u}-\mathbf{u}_h\|_{L^2}$")
    ax[1].loglog(hs, eF[:, 1], "s-", label=r"$|\mathbf{u}-\mathbf{u}_h|_{H^1}$")
    ax[1].loglog(hs, eF[:, 2], "^-", label=r"$\|p-p_h\|_{L^2}$")
    for a, ref in zip(ax, (eT[0, 0], eF[0, 0])):
        a.loglog(hs, ref * (hs / hs[0]) ** 2, "k--", lw=.8, label=r"$O(h^2)$")
        a.loglog(hs, ref * 3 * (hs / hs[0]), "k:", lw=.8, label=r"$O(h)$")
        a.set_xlabel("h"); a.legend(fontsize=7)
        a.set_xticks(hs, [f"1/{n}" for n in ns]); a.minorticks_off(); a.grid(alpha=.3, which="both")
    ax[0].set_title("Energy equation (MMS)"); ax[1].set_title(r"Navier--Stokes (MMS, $\nu=0.05$)")
    fig.savefig(f"{OUT}/fig_convergence.png"); plt.close(fig)


# ------------------------------------------------------------ 4. transient conduction
def test_transient():
    print("4. Transient conduction: first law, decay rate, Lyapunov (2nd-law) functional")
    al, n, dt, nsteps = 1.0, 32, 2.5e-3, 80
    m = Mesh(n, n)
    pb = Problem(nu=1, alpha=al, solve_flow=False)          # all walls adiabatic
    s = Solver(m, pb)
    U0 = s.initial_state()
    T0 = np.cos(np.pi * m.xy[:, 0]) + 0.5 * np.cos(2 * np.pi * m.xy[:, 1]) + 2.0
    U0[T_ * s.N:] = T0
    s.element_blocks(U0)
    import scipy.sparse as sp
    r = m.conn[:, :, None].repeat(4, 2).ravel(); c = m.conn[:, None, :].repeat(4, 1).ravel()
    M = sp.coo_matrix((s._last["M"].ravel(), (r, c)), shape=(m.nn, m.nn)).tocsr()
    energy, lyap, amp, times = [], [], [], []

    def rec(k, U):
        T = U[T_ * s.N:]
        E = (M @ T).sum()
        energy.append(E)
        dT = T - E / m.Lx / m.Ly
        lyap.append(0.5 * dT @ (M @ dT))
        amp.append(2 * (M @ T) @ np.cos(np.pi * m.xy[:, 0]))
        times.append(k * dt)
    rec(0, U0)
    s.solve_transient(U0, dt, nsteps, callback=rec)
    energy, lyap, amp, times = map(np.array, (energy, lyap, amp, times))
    drift = abs(energy - energy[0]).max() / energy[0]
    check("total thermal energy drift (insulated box)", drift, drift < 1e-12)
    mono = np.all(np.diff(lyap) <= 1e-14)
    check("0.5||T-Tmean||^2 non-increasing (2nd law, Lyapunov)", np.diff(lyap).max(), mono)
    exact = amp[0] * np.exp(-al * np.pi ** 2 * times)
    # backward Euler + Q1 exact discrete decay factor for the cos(pi x) mode
    hh = 1.0 / n
    lam_h = (6 / hh ** 2) * (1 - np.cos(np.pi * hh)) / (2 + np.cos(np.pi * hh))
    disc = amp[0] * (1 + al * lam_h * dt) ** (-np.arange(len(times)))
    e_disc = abs(amp - disc).max() / amp[0]
    e_cont = abs(amp - exact).max() / amp[0]
    check("cos(pi x) mode amplitude vs discrete theory", e_disc, e_disc < 1e-8)
    check("cos(pi x) mode amplitude vs exact exp(-alpha pi^2 t)", e_cont, e_cont < 0.02)
    RESULTS["transient"] = dict(drift=drift, mode_err_exact=e_cont, mode_err_discrete=e_disc)
    fig, ax = plt.subplots(1, 3, figsize=(9, 2.6))
    ax[0].plot(times, (energy - energy[0]) / energy[0]); ax[0].set_title(r"$(E(t)-E_0)/E_0$")
    ax[1].semilogy(times, lyap); ax[1].set_title(r"$\frac{1}{2}\|T-\bar T\|^2_{L^2}$")
    ax[2].semilogy(times, amp, "o", ms=3, label="FEM"); ax[2].semilogy(times, exact, "k-", label=r"$e^{-\alpha\pi^2 t}$")
    ax[2].legend(); ax[2].set_title(r"amplitude of $\cos\pi x$ mode")
    for a in ax: a.set_xlabel("t"); a.grid(alpha=.3)
    fig.tight_layout(); fig.savefig(f"{OUT}/fig_transient.png"); plt.close(fig)


# -------------------------------------------------------- 5. lid-driven cavity + heat
def conservation_checks(s, tag, T_hot_wall, T_cold_wall, moving=None, singular=False, defer=(), record=True):
    """singular=True (classic lid): velocity is discontinuous at the two lid corners, the
    exact dissipation diverges logarithmically and div u_h is O(1/h) in the corner elements,
    so the local metrics are reported as INFO only."""
    if not record:                       # compute only (used for coarse-mesh companions)
        global check
        _chk, check = check, (lambda *a, **k: None)
    infk = lambda key: dict(info=singular or key in defer)
    R = post.reactions(s)
    Qh, Qc = post.wall_heat(s, T_hot_wall, R), post.wall_heat(s, T_cold_wall, R)
    imb = abs(Qh + Qc) / abs(Qh)
    check(f"{tag}: first law |Q_hot+Q_cold|/Q_hot", imb, imb < 1e-9)
    check(f"{tag}: heat flows hot->cold (Q_hot>0)", Qh, Qh > 0)
    mf = post.line_mass_fluxes(s)
    check(f"{tag}: max net line mass flux / circulation", mf, mf < 1e-2, **infk('mass'))
    dv = post.divergence_norm(s)
    check(f"{tag}: ||div u||/||grad u||", dv, dv < 2e-2, **infk('div'))
    phi = post.dissipation(s)
    work = post.lid_power(s, R, moving) if moving else post.buoyancy_work(s)
    kb = abs(work - phi) / phi
    check(f"{tag}: kinetic-energy budget |P-Phi|/Phi", kb, kb < 2e-2, **infk('ke'))
    sg, so = post.entropy_balance(s, T_ref=10.0, R=R)
    eb = abs(sg - so) / sg
    check(f"{tag}: entropy balance |S_gen-S_out|/S_gen", eb, eb < 2e-2, **infk('entropy'))
    T = s.fields()["T"]
    check(f"{tag}: max-principle overshoot", max(T.max() - 1, -T.min(), 0), max(T.max() - 1, -T.min()) < 2e-2, **infk('overshoot'))
    if not record:
        check = _chk
    return dict(Q_hot=Qh, Q_cold=Qc, imbalance=imb, mass_flux=mf, div=dv, dissipation=phi,
                power=work, ke_budget=kb, S_gen=sg, S_out=so, Tmin=T.min(), Tmax=T.max())


def plot_fields(s, title, fname, nlev=14):
    m = s.mesh
    psi = post.stream_function(s)
    T = s.fields()["T"]
    fig, ax = plt.subplots(1, 2, figsize=(6.6, 3.1))
    ax[0].contour(m.X, m.Y, psi, nlev, colors="k", linewidths=.6)
    ax[0].contourf(m.X, m.Y, psi, 40, cmap="RdBu_r"); ax[0].set_title(r"stream function $\psi$")
    cf = ax[1].contourf(m.X, m.Y, T, 21, cmap="inferno"); ax[1].set_title("temperature $T$")
    ax[1].contour(m.X, m.Y, T, 11, colors="w", linewidths=.4)
    fig.colorbar(cf, ax=ax[1], fraction=.046)
    for a in ax: a.set_aspect("equal"); a.set_xticks([0, .5, 1]); a.set_yticks([0, .5, 1])
    fig.suptitle(title, y=1.03); fig.savefig(f"{OUT}/{fname}"); plt.close(fig)


def test_lid_driven(n):
    print("5. Lid-driven cavity with heated lid (Pr=0.71), vs Ghia et al. 1982")
    m = Mesh(n, n, grading=0.5)
    U, out, sols = None, {}, {}
    for Re in (100, 400, 1000):
        pb = Problem(nu=1 / Re, alpha=1 / (Re * 0.71),
                     velocity_bc=[("top", (1.0, 0.0))] + WALLS_NOSLIP,   # corners: no-slip wins
                     temperature_bc=[("top", 1.0), ("bottom", 0.0)])
        s = Solver(m, pb)
        t0 = time.time()
        U = s.solve_steady(U0=U)
        print(f"  Re={Re}: {s.iterations} Newton iterations, {time.time() - t0:.1f}s")
        if Re == 400:
            continue
        ui, vi = post.interpolator(s, "u"), post.interpolator(s, "v")
        u_c = ui(np.column_stack([GHIA_Y, 0.5 * np.ones_like(GHIA_Y)]))
        v_c = vi(np.column_stack([0.5 * np.ones_like(GHIA_X), GHIA_X]))
        eu = np.abs(u_c - GHIA_U[Re]).max(); ev = np.abs(v_c - GHIA_V[Re]).max()
        psi_min = post.stream_function(s).min()
        epsi = abs(psi_min - GHIA_PSI_MIN[Re]) / abs(GHIA_PSI_MIN[Re])
        check(f"Re={Re}: max |u - u_Ghia| on x=1/2", eu, eu < (0.01 if Re == 100 else 0.03))
        check(f"Re={Re}: max |v - v_Ghia| on y=1/2", ev, ev < (0.01 if Re == 100 else 0.03))
        check(f"Re={Re}: psi_min rel. error", epsi, epsi < 0.02, f"(psi_min={psi_min:.5f})")
        c = conservation_checks(s, f"lid Re={Re}", "top", "bottom", moving="top", singular=True)
        out[Re] = dict(newton_its=s.iterations, u_err=eu, v_err=ev, psi_min=psi_min,
                       psi_err=epsi, Nu_top=c["Q_hot"] / pb.alpha, **c)
        sols[Re] = s
        plot_fields(s, f"Lid-driven cavity, Re={Re}, Pr=0.71 (hot lid)", f"fig_lid_Re{Re}.png")
    RESULTS["lid"] = out
    fig, ax = plt.subplots(1, 2, figsize=(7.2, 3.2))
    yy = np.linspace(0, 1, 401)
    for Re, st in zip((100, 1000), ("C0", "C3")):
        s = sols[Re]
        ax[0].plot(post.interpolator(s, "u")(np.column_stack([yy, .5 + 0 * yy])), yy, st, label=f"FEM Re={Re}")
        ax[0].plot(GHIA_U[Re], GHIA_Y, "o", mfc="none", color=st, label=f"Ghia Re={Re}")
        ax[1].plot(yy, post.interpolator(s, "v")(np.column_stack([.5 + 0 * yy, yy])), st, label=f"FEM Re={Re}")
        ax[1].plot(GHIA_X, GHIA_V[Re], "o", mfc="none", color=st, label=f"Ghia Re={Re}")
    ax[0].set_xlabel("u(0.5, y)"); ax[0].set_ylabel("y"); ax[1].set_xlabel("x"); ax[1].set_ylabel("v(x, 0.5)")
    for a in ax: a.grid(alpha=.3); a.legend(fontsize=7)
    fig.tight_layout(); fig.savefig(f"{OUT}/fig_ghia.png"); plt.close(fig)


def test_regularised_lid(n):
    print("5b. Regularised lid u=16x^2(1-x)^2 (smooth solution): all balance laws enforced")
    lid = lambda x, y: (16 * x ** 2 * (1 - x) ** 2, 0 * x)
    out = {}
    runs = {}
    for nn in (n // 2, n):
        m = Mesh(nn, nn, grading=0.5)
        U = None
        for Re in (100, 400, 1000):
            pb = Problem(nu=1 / Re, alpha=1 / (Re * 0.71), velocity_bc=[("top", lid)] + WALLS_NOSLIP,
                         temperature_bc=[("top", 1.0), ("bottom", 0.0)])
            s = Solver(m, pb)
            U = s.solve_steady(U0=U)
            print(f"  {nn}x{nn} Re={Re}: {s.iterations} Newton iterations")
            if Re != 400:
                runs[(nn, Re)] = s
    for Re in (100, 1000):
        # at Re=1000 the KE-budget gap (numerical dissipation of SUPG/PSPG/LSIC) and the SUPG
        # overshoot are O(h^p) discretisation errors: required to converge under refinement
        defer = ("ke", "overshoot") if Re == 1000 else ()
        fine = conservation_checks(runs[(n, Re)], f"reg. lid Re={Re} ({n}^2)", "top", "bottom",
                                   moving="top", defer=defer)
        if defer:
            coarse = conservation_checks(runs[(n // 2, Re)], "", "top", "bottom", moving="top", record=False)
            for key, lab in (("ke_budget", "kinetic-energy budget gap"), ("over", "max-principle overshoot")):
                ov = lambda c: max(c["Tmax"] - 1, -c["Tmin"], 0.0)
                ec, ef = (coarse[key], fine[key]) if key == "ke_budget" else (ov(coarse), ov(fine))
                rate = np.log2(ec / ef)
                check(f"reg. lid Re={Re}: {lab} converges ({n//2}^2: {ec:.3g} -> {n}^2: {ef:.3g}), order",
                      rate, ef < 0.6 * ec)
            fine["coarse"] = coarse
        fine["psi_min"] = post.stream_function(runs[(n, Re)]).min()
        out[Re] = fine
        plot_fields(runs[(n, Re)], f"Regularised lid, Re={Re}, Pr=0.71", f"fig_reglid_Re{Re}.png")
    RESULTS["regularised_lid"] = out


# ------------------------------------------------- 6. differentially heated cavity
def test_natural_convection(n, ras):
    print("6. Differentially heated cavity (Pr=0.71), vs de Vahl Davis 1983")
    m = Mesh(n, n, grading=0.6)
    U, out, cuts = None, {}, {}
    for Ra in ras:
        Pr = 0.71
        pb = Problem(nu=Pr, alpha=1.0, beta=Ra * Pr, gravity=(0, 1),
                     velocity_bc=[("top", (0, 0))] + WALLS_NOSLIP,
                     temperature_bc=[("left", 1.0), ("right", 0.0)])
        s = Solver(m, pb)
        t0 = time.time()
        U = s.solve_steady(U0=U)
        print(f"  Ra={Ra:.0e}: {s.iterations} Newton iterations, {time.time() - t0:.1f}s")
        R = post.reactions(s)
        Nu = post.wall_heat(s, "left", R)
        yy = np.linspace(0, 1, 4001)
        uline = post.interpolator(s, "u")(np.column_stack([yy, .5 + 0 * yy]))
        vline = post.interpolator(s, "v")(np.column_stack([.5 + 0 * yy, yy]))
        umax, ymax = uline.max(), yy[uline.argmax()]
        vmax, xmax = vline.max(), yy[vline.argmax()]
        ref = DVD[Ra]
        e = dict(u=abs(umax - ref[0]) / ref[0], v=abs(vmax - ref[2]) / ref[2], Nu=abs(Nu - ref[4]) / ref[4])
        tol = 0.01 if Ra <= 1e5 else 0.02
        check(f"Ra={Ra:.0e}: Nu_avg", Nu, e["Nu"] < tol, f"(ref {ref[4]}, err {100 * e['Nu']:.2f}%)")
        check(f"Ra={Ra:.0e}: u_max", umax, e["u"] < 2 * tol, f"(ref {ref[0]}, err {100 * e['u']:.2f}%)")
        check(f"Ra={Ra:.0e}: v_max", vmax, e["v"] < 2 * tol, f"(ref {ref[2]}, err {100 * e['v']:.2f}%)")
        c = conservation_checks(s, f"Ra={Ra:.0e}", "left", "right")
        xc, Qc = post.cut_heat_fluxes(s)
        cut_dev = abs(Qc - Nu).max() / Nu
        check(f"Ra={Ra:.0e}: heat flux through every vertical cut == Nu", cut_dev, cut_dev < 1e-8)
        Nu_cold = -post.wall_heat(s, "right", R)
        cuts[Ra] = (xc, Qc / Nu)
        out[f"{Ra:.0e}"] = dict(newton_its=s.iterations, Nu=Nu, Nu_cold=Nu_cold, umax=umax, y_umax=ymax,
                                vmax=vmax, x_vmax=xmax, err=e, cut_dev=cut_dev, ref=ref, **c)
        plot_fields(s, f"Heated cavity, Ra={Ra:.0e}, Pr=0.71", f"fig_nat_Ra{int(np.log10(Ra))}.png")
    RESULTS["natural"] = out
    fig, ax = plt.subplots(figsize=(4.2, 2.6))
    for Ra, (xc, q) in cuts.items():
        ax.plot(xc, q - 1, ".-", ms=2, label=f"Ra={Ra:.0e}")
    ax.set_xlabel("cut position x"); ax.set_ylabel(r"$Q(x)/Q_{hot}-1$"); ax.grid(alpha=.3); ax.legend(fontsize=7)
    ax.set_title("Heat crossing each vertical cut (first law)")
    fig.tight_layout(); fig.savefig(f"{OUT}/fig_cutflux.png"); plt.close(fig)


# ---------------------------------------------------- 7. unstructured P1 (GUI pipeline)
def test_unstructured():
    print("7. Unstructured P1 triangles from sketches (GUI pipeline)")
    from fem2d import presets
    from fem2d.case import run, Case
    from fem2d.geometry import mesh_sketch, TriGeometry
    # element matrices: K^e = (b b^T + c c^T)/(4A), M^e = A/12 (1 + I)
    sk = presets.get("conduction")["sketch"]
    m = mesh_sketch(sk, 0.1)
    g = TriGeometry(m)
    K = np.einsum("eg,ega,egb->eab", g.wd, g.dNdx, g.dNdx) + np.einsum("eg,ega,egb->eab", g.wd, g.dNdy, g.dNdy)
    M = np.einsum("eg,ga,gb->eab", g.wd, g.N, g.N)
    p = m.xy[m.conn]
    b = np.stack([p[:, 1, 1] - p[:, 2, 1], p[:, 2, 1] - p[:, 0, 1], p[:, 0, 1] - p[:, 1, 1]], 1)
    c = np.stack([p[:, 2, 0] - p[:, 1, 0], p[:, 0, 0] - p[:, 2, 0], p[:, 1, 0] - p[:, 0, 0]], 1)
    Kc = (b[:, :, None] * b[:, None] + c[:, :, None] * c[:, None]) / (4 * m.area[:, None, None])
    Mc = m.area[:, None, None] / 12 * (np.ones((3, 3)) + np.eye(3))
    eK, eM = abs(K - Kc).max() / abs(Kc).max(), abs(M - Mc).max() / abs(Mc).max()
    check("P1 element K^e vs closed form (rel.)", eK, eK < 1e-12)
    check("P1 element M^e vs closed form (rel.)", eM, eM < 1e-12)
    # patch test: linear temperature on a domain with a curved hole
    ents = [dict(id=i, type="line", p1=a, p2=b2, heat={"type": "temperature", "T": t})
            for i, (a, b2, t) in enumerate([([0, 0], [2, 0], None), ([2, 0], [2, 1], 0.0), ([2, 1], [0, 1], None), ([0, 1], [0, 0], 1.0)])]
    for e in ents:
        if e["heat"]["T"] is None:
            e["heat"] = {"type": "insulated"}
    ents.append(dict(id=4, type="circle", c=[1.0, 0.5], r=0.2))
    case, fr, rep = run({"entities": ents}, 0.08, dict(solve_flow=False, alpha=1.0), {"type": "steady"}, log=lambda *a: None)
    # with a hole the exact solution is not linear; use a hole-free domain for the patch test
    ents2 = [e for e in ents if e["id"] < 4]
    case2, fr2, _ = run({"entities": ents2}, 0.15, dict(solve_flow=False, alpha=1.0), {"type": "steady"}, log=lambda *a: None)
    T = fr2[0][1][3 * case2.mesh.nn:]
    err = abs(T - (1 - case2.mesh.xy[:, 0] / 2)).max()
    check("P1 patch test: linear T reproduced on unstructured mesh", err, err < 1e-12)
    check("conduction around a hole: energy balance (rel.)", abs(rep["energy_imbalance"]) / rep["energy_scale"],
          abs(rep["energy_imbalance"]) / rep["energy_scale"] < 1e-10)
    # heated cavity on triangles vs de Vahl Davis
    P = presets.get("heated_cavity")
    case, fr, rep = run(P["sketch"], 0.02, P["physics"], P["analysis"], log=lambda *a: None)
    Nu = [r for r in rep["edges"] if r["heat"] == "temperature" and r["mean_T"] > 0.5][0]["heat_in_conduction"]
    check("P1 heated cavity Ra=1e4: Nu", Nu, abs(Nu - 2.243) / 2.243 < 0.01, f"(ref 2.243, err {100 * abs(Nu - 2.243) / 2.243:.2f}%)")
    check("P1 heated cavity: energy balance (rel.)", abs(rep["energy_imbalance"]) / rep["energy_scale"],
          abs(rep["energy_imbalance"]) / rep["energy_scale"] < 1e-10)
    # DFG 2D-1 cylinder: drag, inflow = outflow, energy balance with advection through the outlet
    P = presets.get("cylinder")
    case, fr, rep = run(P["sketch"], P["h"], P["physics"], P["analysis"], log=lambda *a: None)
    cyl = [r for r in rep["edges"] if r["type"] == "circle"][0]
    CD = 2 * cyl["Fx"] / (0.2 ** 2 * 0.1)
    check("DFG 2D-1 cylinder: drag coefficient C_D", CD, abs(CD - 5.5795) / 5.5795 < 0.02, f"(ref 5.5795, err {100 * abs(CD - 5.5795) / 5.5795:.2f}%)")
    inflow = -[r for r in rep["edges"] if r["flow"] == "inlet"][0]["volume_out"]
    exact_in = 0.3 * 0.41 * 2 / 3
    check("DFG inlet flow rate vs 2/3 U_max H", inflow, abs(inflow - exact_in) / exact_in < 0.01, f"(exact {exact_in:.5f})")
    mb = abs(rep["mass_imbalance"]) / rep["mass_scale"]
    check("DFG: inflow = outflow (rel.)", mb, mb < 1e-8)
    eb = abs(rep["energy_imbalance"]) / rep["energy_scale"]
    check("DFG: heat from cylinder = heat advected out (rel.)", eb, eb < 1e-9)
    # GUI (FluidSim 2D) JSON -> fem2d: heated cavity as the GUI stores it (vector lid, signed arcs)
    from fem2d.compat import from_gui
    sq = [[0, 0], [1, 0], [1, 1], [0, 1]]
    gui = dict(physics=dict(nu=0.71, kappa=1.0, beta=7100.0, gdir=[0, -1], solveFlow=True, solveHeat=True, h=0.02),
               entities=[dict(id=i, kind="line", p0=sq[i], p1=sq[(i + 1) % 4],
                              bc=dict(flow="wall", flowVal=[0, 0], heat={3: "temperature", 1: "temperature"}.get(i, "insulated"),
                                      heatVal=[1.0 if i == 3 else 0.0, 0])) for i in range(4)])
    sk_g, h_g, ph_g, _ = from_gui(gui)
    _, _, rep_g = run(sk_g, h_g, ph_g, {"type": "steady"}, log=lambda *a: None)
    Nu_g = [r for r in rep_g["edges"] if r["id"] == 3][0]["heat_in_conduction"]
    check("GUI JSON heated cavity Ra=1e4 (via compat): Nu", Nu_g, abs(Nu_g - 2.243) / 2.243 < 0.01, f"(ref 2.243)")
    arc_sk, _, _, _ = from_gui(dict(entities=[dict(id=0, kind="arc", c=[0, 0], r=1, a0=1.0, sweep=-2.0)]))
    a_ok = abs(arc_sk["entities"][0]["a0"] + 1.0) < 1e-15 and abs(arc_sk["entities"][0]["a1"] - 1.0) < 1e-15
    check("GUI clockwise arc -> CCW arc (a0, a1) = (-1, 1)", 0, a_ok)
    RESULTS["unstructured"] = dict(Nu_cavity=Nu, CD=CD, CL=2 * cyl["Fy"] / 0.004, inflow=inflow, mass=mb, energy=eb,
                                   nodes_cylinder=rep["nodes"])


def write_summary():
    with open(f"{OUT}/results.json", "w") as f:
        json.dump(dict(results=RESULTS, checks=CHECKS), f, indent=1, default=float)
    esc = lambda t: (t.replace("_", r"\_").replace("^", r"\^{}").replace("|", r"$|$")
                     .replace("->", r"$\to$").replace(">", r"$>$").replace("==", "=").replace("%", r"\%"))
    lines = [r"\begin{longtable}{p{0.62\textwidth}rc}", r"\toprule Check & Value & Result\\ \midrule\endhead"]
    for c in CHECKS:
        lines.append(f"{esc(c['name'] + ' ' + c['detail'])} & {c['value']:.3g} & "
                     f"{ {True: 'PASS', False: r'\textbf{FAIL}', None: r'\emph{info}'}[c['passed']] }\\\\")
    lines += [r"\bottomrule", r"\end{longtable}"]
    with open(f"{OUT}/checks_table.tex", "w") as f:
        f.write("\n".join(lines))
    # benchmark tables
    nat = RESULTS.get("natural", {})
    L = [r"\begin{tabular}{lrrrrrr}\toprule",
         r"$Ra$ & $\overline{Nu}$ & ref. & $u_{\max}$ & ref. & $v_{\max}$ & ref.\\ \midrule"]
    for k, d in nat.items():
        r = d["ref"]
        L.append(f"$10^{{{int(np.log10(float(k)))}}}$ & {d['Nu']:.4f} & {r[4]} & {d['umax']:.3f} & {r[0]} & "
                 f"{d['vmax']:.3f} & {r[2]}\\\\")
    L += [r"\bottomrule\end{tabular}"]
    with open(f"{OUT}/natural_table.tex", "w") as f:
        f.write("\n".join(L))
    lid = RESULTS.get("lid", {})
    L = [r"\begin{tabular}{lrrrrr}\toprule",
         r"$Re$ & $\psi_{\min}$ & Ghia $\psi_{\min}$ & $\max|u-u_G|$ & $\max|v-v_G|$ & $Nu_{lid}$\\ \midrule"]
    for k, d in lid.items():
        L.append(f"{k} & {d['psi_min']:.5f} & {GHIA_PSI_MIN[int(k)]} & {d['u_err']:.4f} & {d['v_err']:.4f} & {d['Nu_top']:.3f}\\\\")
    L += [r"\bottomrule\end{tabular}"]
    with open(f"{OUT}/lid_table.tex", "w") as f:
        f.write("\n".join(L))
    un = RESULTS.get("unstructured")
    if un:
        L = [r"\begin{tabular}{lrr}\toprule Quantity & FEM2D ($P_1$) & reference\\ \midrule",
             f"Heated cavity $Ra=10^4$: $\\overline{{Nu}}$ & {un['Nu_cavity']:.4f} & 2.243\\\\",
             f"DFG 2D-1 cylinder ($Re=20$): $C_D$ ({un['nodes_cylinder']} nodes) & {un['CD']:.4f} & 5.5795\\\\",
             f"DFG 2D-1 inflow rate & {un['inflow']:.5f} & {0.3*0.41*2/3:.5f}\\\\",
             f"Inflow $-$ outflow (relative) & {un['mass']:.1e} & 0\\\\",
             f"Energy balance with outlet advection (relative) & {un['energy']:.1e} & 0\\\\",
             r"\bottomrule\end{tabular}"]
        with open(f"{OUT}/unstructured_table.tex", "w") as f:
            f.write("\n".join(L))
    npass = sum(bool(c["passed"]) for c in CHECKS)
    nstrict = sum(c["passed"] is not None for c in CHECKS)
    with open(f"{OUT}/summary.tex", "w") as f:
        f.write(f"\\newcommand{{\\npass}}{{{npass}}}\\newcommand{{\\nchecks}}{{{nstrict}}}"
                f"\\newcommand{{\\ninfo}}{{{len(CHECKS) - nstrict}}}\n")
    return npass, nstrict


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    a = ap.parse_args()
    import os; os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    test_elements_and_cells()
    test_conduction_patch()
    test_convergence([8, 16, 32, 64] if not a.quick else [8, 16, 32])
    test_transient()
    test_lid_driven(48 if a.quick else 96)
    test_regularised_lid(48 if a.quick else 96)
    test_natural_convection(48 if a.quick else 96, [1e3, 1e4, 1e5] if a.quick else [1e3, 1e4, 1e5, 1e6])
    test_unstructured()
    npass, nstrict = write_summary()
    print(f"\n{npass}/{nstrict} pass/fail checks passed ({len(CHECKS) - nstrict} info) in {time.time() - t0:.0f}s")
    raise SystemExit(0 if npass == nstrict else 1)
