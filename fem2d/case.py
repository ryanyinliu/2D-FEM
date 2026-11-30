"""A simulation *case* built from a GUI sketch: per-edge boundary conditions, physics,
solve strategy (steady Newton / transient backward Euler) and an engineering report.

Boundary conditions are stored on each sketch entity:

    entity["flow"] = {"type": "wall" | "moving" | "inlet" | "outlet" | "slip",
                      "speed": U, "profile": "uniform" | "parabolic", "reverse": bool}
    entity["heat"] = {"type": "insulated" | "temperature" | "flux" | "convection",
                      "T": T_wall, "q": q_in, "h": h_c, "Tinf": T_ambient}

Weak-form treatment on an edge Gamma_e (n = outward unit normal):

    wall      u = 0                              (Dirichlet)
    moving    u = U t                            (Dirichlet, t = edge tangent)
    inlet     u = -U f(s) n  or  U f(s) (cos a, sin a)   (Dirichlet, f = 1 or 4s(1-s))
    outlet    nu du/dn - p n = 0                 (natural, "do nothing")
    slip      u.n = 0, zero shear                (penalty  gamma int (w.n)(u.n))
    temperature  T = T_w                         (Dirichlet; reaction = heat in)
    flux         alpha dT/dn = q                 (+ int s q)
    convection   alpha dT/dn = h (T_inf - T)     (+ h int s T  /  + h T_inf int s)
    insulated    alpha dT/dn = 0                 (natural)

The conservative energy convection -int grad s.(uT) is completed on every edge with
+int s T (u.n), so "insulated"/"flux" fix only the *conductive* flux and heat is carried
out through outlets.  Summing all energy rows (s = 1) then gives an exact discrete energy
balance, which the report checks.
"""
import time

import numpy as np
import scipy.sparse as sp

from .geometry import mesh_sketch, point_on_entity
from .solver import Problem, Solver, U_, V_, P_, T_

DEFAULT_FLOW = {"type": "wall", "speed": 1.0, "profile": "uniform", "reverse": False}
DEFAULT_HEAT = {"type": "insulated", "T": 0.0, "q": 0.0, "h": 1.0, "Tinf": 0.0}
class Cancelled(Exception):
    """Raised when the user cancels a running solve."""


GAUSS2 = (np.array([0.5 - 0.5 / np.sqrt(3), 0.5 + 0.5 / np.sqrt(3)]), np.array([0.5, 0.5]))


def _flow(e):
    return {**DEFAULT_FLOW, **(e.get("flow") or {})}


def _heat(e):
    return {**DEFAULT_HEAT, **(e.get("heat") or {})}


class EdgeBoundary:
    """Boundary integrals on mesh edges: energy outflow, heat flux, convection, slip."""

    def __init__(self, mesh, physics, ref_speed):
        self.m = mesh
        self.slip, self.flux, self.conv = [], [], []
        for k, eid in enumerate(mesh.bmarks):
            e = mesh.entities[eid]
            f, hb = _flow(e), _heat(e)
            if f["type"] == "slip":
                self.slip.append(k)
            if hb["type"] == "flux":
                self.flux.append((k, float(hb["q"])))
            if hb["type"] == "convection":
                self.conv.append((k, float(hb["h"]), float(hb["Tinf"])))
        nu = physics["nu"]
        L = mesh.blen
        self.gamma = 1e5 * np.maximum(nu, ref_speed * L) / L      # slip penalty per edge

    def assemble(self, solver, U):
        m, N = self.m, solver.N
        be, L, n = m.bedges, m.blen, m.bnormal
        r, c, v, rj, cj, vj = [], [], [], [], [], []
        b = np.zeros(solver.ndof)
        xi, w = GAUSS2
        phi = np.column_stack([1 - xi, xi])                        # (2 gauss, 2 nodes)
        Me = (phi.T * w) @ phi                                     # int phi_a phi_b / L
        ue, ve, Te = U[U_ * N:][be], U[V_ * N:][be], U[T_ * N:][be]
        un = (ue @ phi.T) * n[:, :1] + (ve @ phi.T) * n[:, 1:]       # (nb,2) u.n at gauss pts
        Tg = Te @ phi.T
        # energy: + int N_a N_b (u.n) T_b ;  Newton: + int N_a T (du.n)
        Aadv = np.einsum("g,ga,gb,eg->eab", w, phi, phi, un) * L[:, None, None]
        Jt = np.einsum("g,ga,gb,eg->eab", w, phi, phi, Tg) * L[:, None, None]

        def add(lst_r, lst_c, lst_v, fr, fc, blk, edges=slice(None)):
            ed = be[edges]
            lst_r.append((fr * N + ed[:, :, None].repeat(2, 2)).ravel())
            lst_c.append((fc * N + ed[:, None, :].repeat(2, 1)).ravel())
            lst_v.append(blk.ravel())
        if solver.pb.solve_flow:
            add(r, c, v, T_, T_, Aadv)
            add(rj, cj, vj, T_, U_, Jt * n[:, 0, None, None])
            add(rj, cj, vj, T_, V_, Jt * n[:, 1, None, None])
        if self.conv:
            k = np.array([x[0] for x in self.conv])
            hc = np.array([x[1] for x in self.conv])
            ti = np.array([x[2] for x in self.conv])
            add(r, c, v, T_, T_, (hc * L[k])[:, None, None] * Me, k)
            np.add.at(b, T_ * N + be[k], (hc * ti * L[k])[:, None] * 0.5)
        if self.flux:
            k = np.array([x[0] for x in self.flux])
            q = np.array([x[1] for x in self.flux])
            np.add.at(b, T_ * N + be[k], (q * L[k])[:, None] * 0.5)
        if self.slip and solver.pb.solve_flow:
            k = np.array(self.slip)
            g = (self.gamma[k] * L[k])[:, None, None] * Me
            nx, ny = n[k, 0, None, None], n[k, 1, None, None]
            for fr, a in ((U_, nx), (V_, ny)):
                for fc, bb in ((U_, nx), (V_, ny)):
                    add(r, c, v, fr, fc, g * a * bb, k)
        shp = (solver.ndof, solver.ndof)
        mk = lambda R, C, Vv: (sp.coo_matrix((np.concatenate(Vv), (np.concatenate(R), np.concatenate(C))), shape=shp).tocsr()
                               if R else sp.csr_matrix(shp))
        return mk(r, c, v), mk(rj, cj, vj), b


class Case:
    def __init__(self, sketch, h, physics):
        self.sketch, self.h = sketch, float(h)
        ph = dict(nu=0.01, alpha=0.01, beta=0.0, gravity=[0.0, -1.0], solve_flow=True,
                  Q=0.0, T0=0.0)
        ph.update(physics or {})
        self.ph = ph
        self.mesh = m = mesh_sketch(sketch, self.h)
        self.velocity_bc, self.temperature_bc = [], []
        self.T_owner = {}                      # Dirichlet-T node -> entity id (for the report)
        self.V_owner = {}                      # Dirichlet-velocity node -> entity id
        speeds = [1e-30]
        ordered = sorted(m.entities.values(), key=lambda e: {"inlet": 0, "moving": 1}.get(_flow(e)["type"], 2))
        for e in ordered:
            f = _flow(e)
            nodes = m.walls[e["id"]]
            if f["type"] == "wall":
                self.velocity_bc.append((e["id"], (0.0, 0.0)))
            elif f["type"] == "moving" and f.get("U") is not None:   # constant wall velocity vector
                Ux, Uy = map(float, f["U"])
                speeds.append(float(np.hypot(Ux, Uy)))
                self.velocity_bc.append((e["id"], (Ux, Uy)))
            elif f["type"] == "moving":                               # tangential speed along the edge
                U = float(f["speed"]) * (-1 if f["reverse"] else 1)
                speeds.append(abs(U))
                self.velocity_bc.append((e["id"], self._moving(e, U)))
            elif f["type"] == "inlet":
                U = float(f["speed"])
                speeds.append(abs(U))
                self.velocity_bc.append((e["id"], self._inlet(e, U, f["profile"], f.get("angle"))))
        for eid, _ in self.velocity_bc:        # later entries win at shared corner nodes
            for nd in m.walls[eid]:
                self.V_owner[nd] = eid
        for e in m.entities.values():
            hb = _heat(e)
            if hb["type"] == "temperature":
                self.temperature_bc.append((e["id"], float(hb["T"])))
                for nd in m.walls[e["id"]]:
                    self.T_owner[nd] = e["id"]
        self.has_outlet = any(_flow(e)["type"] == "outlet" for e in m.entities.values())
        self.ref_speed = max(speeds)
        self.warnings = []
        has_T = bool(self.temperature_bc) or any(_heat(e)["type"] == "convection" for e in m.entities.values())
        g = np.asarray(ph["gravity"], float)
        g = -g / (np.linalg.norm(g) or 1.0)    # buoyancy acts against gravity for hot fluid
        pin = None if self.has_outlet else (int(m.middle_cells[0] if len(m.middle_cells) else 0), 0.0)
        Q = float(ph["Q"])
        self.problem = Problem(nu=float(ph["nu"]), alpha=float(ph["alpha"]), beta=float(ph["beta"]),
                               gravity=tuple(g), velocity_bc=self.velocity_bc,
                               temperature_bc=self.temperature_bc, pressure_pin=pin,
                               heat_source=(lambda x, y: Q + 0 * x) if Q else None,
                               solve_flow=bool(ph["solve_flow"]))
        self.T_pinned = False
        if not has_T:
            # pure-Neumann temperature: fix the (otherwise arbitrary) level at one node
            self.problem.temperature_bc_fn = None
            self.T_pinned = True
        self.boundary = EdgeBoundary(m, ph, self.ref_speed)
        self.solver = Solver(m, self.problem, boundary=self.boundary)
        if self.T_pinned:
            nd = int(m.middle_cells[0] if len(m.middle_cells) else 0)
            s = self.solver
            s.dir_dofs = np.append(s.dir_dofs, T_ * s.N + nd)
            s.dir_vals = np.append(s.dir_vals, float(ph["T0"]))
            s.free_mask[T_ * s.N + nd] = 0.0
            self.warnings.append("No temperature or convection boundary: the temperature level is "
                                 f"fixed to T0={ph['T0']} at one interior node (steady problem is "
                                 "otherwise singular).")

    # ---------------------------------------------------------- Dirichlet profiles
    def _node_normals(self, eid):
        m = self.m if hasattr(self, "m") else self.mesh
        k = np.where(m.bmarks == eid)[0]
        nrm = np.zeros((m.nn, 2))
        for kk in k:
            for nd in m.bedges[kk]:
                nrm[nd] += m.bnormal[kk] * m.blen[kk]
        return nrm

    def _moving(self, e, U):
        def f(x, y):
            t = point_on_entity(e, np.column_stack([x, y]))
            return U * t[:, 0], U * t[:, 1]
        return f

    def _inlet(self, e, U, profile, angle=None):
        """Inflow u = U f(s) d, with d = -n (normal into the domain) or the unit vector at `angle` deg."""
        m = self.mesh
        nrm = self._node_normals(e["id"])
        nodes = m.walls[e["id"]]
        if angle is not None:
            d = np.array([np.cos(np.radians(angle)), np.sin(np.radians(angle))])
            lut_n = {nd: -d for nd in nodes}          # value below is -mag * lut_n
        else:
            lut_n = {nd: nrm[nd] / (np.linalg.norm(nrm[nd]) or 1) for nd in nodes}
        lut_s = {}
        if e["type"] == "line":
            p1, p2 = np.asarray(e["p1"], float), np.asarray(e["p2"], float)
            d = p2 - p1
            for nd in nodes:
                lut_s[nd] = np.clip((m.xy[nd] - p1) @ d / (d @ d), 0, 1)
        elif e["type"] == "arc":
            sw = (e["a1"] - e["a0"]) % (2 * np.pi) or 2 * np.pi
            for nd in nodes:
                a = np.arctan2(*(m.xy[nd] - e["c"])[::-1])
                lut_s[nd] = ((a - e["a0"]) % (2 * np.pi)) / sw
        else:
            lut_s = {nd: 0.5 for nd in nodes}
        xy2node = {tuple(m.xy[nd]): nd for nd in nodes}

        def f(x, y):
            out_u, out_v = np.zeros(len(x)), np.zeros(len(x))
            for i, p in enumerate(zip(x, y)):
                nd = xy2node[p]
                s = lut_s[nd]
                mag = U * (4 * s * (1 - s) if profile == "parabolic" else 1.0)
                out_u[i], out_v[i] = -mag * lut_n[nd]
            return out_u, out_v
        return f

    # ------------------------------------------------------------------- solving
    def initial_state(self):
        U = self.solver.initial_state()
        free_T = self.solver.free_mask[T_ * self.solver.N:] > 0
        U[T_ * self.solver.N:][free_T] = float(self.ph["T0"])
        return U

    def solve_steady(self, log=print, cancel=None):
        s = self.solver
        U0 = self.initial_state()

        def cb(it, rn, du):
            log(f"Newton {it}: |R|={rn:.2e}, |dU|/|U|={du:.2e}")
            if cancel and cancel():
                raise Cancelled("cancelled")

        def check_cancel(*_):
            if cancel and cancel():
                raise Cancelled("cancelled")
        try:
            U = s.solve_steady(U0, maxit=30, callback=cb)
            return U
        except RuntimeError as err:
            log(f"Direct Newton failed ({err}); continuation in viscosity ...")
        nu0, U = self.problem.nu, U0
        try:
            for fac in (64, 16, 4, 2, 1):
                self.problem.nu = nu0 * fac
                U = s.solve_steady(U, maxit=30, callback=check_cancel)
                log(f"  continuation nu x {fac}: converged in {s.iterations} iterations")
            return U
        except RuntimeError:
            raise RuntimeError("No steady solution found: the flow is probably unsteady at these "
                               "parameters. Use a transient analysis.")
        finally:
            self.problem.nu = nu0

    def solve_transient(self, dt, t_end, save_every=1, log=print, progress=None, cancel=None):
        s = self.solver
        U = self.initial_state()
        nsteps = max(1, int(round(t_end / dt)))
        frames = [(0.0, U.copy())]
        U_prev = None
        for k in range(1, nsteps + 1):
            if cancel and cancel():
                log("cancelled")
                break
            if U_prev is None:            # first step: backward Euler
                dt_eff, U_old, guess = dt, U, U.copy()
            else:                         # BDF2: (3U - 4U^n + U^{n-1}) / (2 dt)
                dt_eff, U_old, guess = 2 * dt / 3, (4 * U - U_prev) / 3, 2 * U - U_prev
            U_new, its = s._newton(guess, dt=dt_eff, U_old=U_old, maxit=40, tol=1e-6, chord=True)
            U_prev, U = U, U_new
            if k % save_every == 0 or k == nsteps:
                frames.append((k * dt, U.copy()))
            if progress:
                progress(k / nsteps)
            if k % max(1, nsteps // 20) == 0:
                log(f"step {k}/{nsteps}  t={k * dt:.4g}  ({its} Newton its)")
        s.U = U
        return frames

    # ------------------------------------------------------------------ results
    def nodal_fields(self, U):
        m, N = self.mesh, self.solver.N
        u, v, p, T = (U[k * N:(k + 1) * N] for k in range(4))
        g = self.solver.geo
        ue, ve = u[m.conn], v[m.conn]
        w_e = np.einsum("ea,ea->e", ve, g.dNdx_c) - np.einsum("ea,ea->e", ue, g.dNdy_c)
        acc, wt = np.zeros(m.nn), np.zeros(m.nn)
        np.add.at(acc, m.conn.ravel(), np.repeat(w_e * m.area, 3))
        np.add.at(wt, m.conn.ravel(), np.repeat(m.area, 3))
        return dict(speed=np.hypot(u, v), u=u, v=v, p=p, T=T, vorticity=acc / wt)

    def report(self, U, steady=True):
        m, s, N = self.mesh, self.solver, self.solver.N
        R = s.residual(U)
        u, v, T = U[U_ * N:(U_ + 1) * N], U[V_ * N:(V_ + 1) * N], U[T_ * N:]
        xi, w = GAUSS2
        phi = np.column_stack([1 - xi, xi])
        be, L, n = m.bedges, m.blen, m.bnormal
        un = (u[be] @ phi.T) * n[:, :1] + (v[be] @ phi.T) * n[:, 1:]
        Tg = T[be] @ phi.T
        q_vol = (un * w).sum(1) * L                      # outward volume flux per edge
        q_adv = -(un * Tg * w).sum(1) * L                # advected heat INTO domain per edge
        rows, tot_cond, tot_adv = [], 0.0, 0.0
        for eid, e in m.entities.items():
            k = m.bmarks == eid
            f, hb = _flow(e), _heat(e)
            if hb["type"] == "temperature":
                nodes = [nd for nd, o in self.T_owner.items() if o == eid]
                cond = float(R[T_ * N + np.array(nodes, int)].sum()) if nodes else 0.0
            elif hb["type"] == "flux":
                cond = float(hb["q"]) * float(L[k].sum())
            elif hb["type"] == "convection":
                cond = float(hb["h"]) * float(((float(hb["Tinf"]) - Tg[k]) * w).sum(1) @ L[k])
            else:
                cond = 0.0
            adv = float(q_adv[k].sum()) if s.pb.solve_flow else 0.0
            vn = np.array([nd for nd, o in self.V_owner.items() if o == eid], int)
            # force exerted BY the fluid ON the boundary = - (reaction on the fluid)
            Fx = -float(R[U_ * N + vn].sum()) if len(vn) and s.pb.solve_flow else 0.0
            Fy = -float(R[V_ * N + vn].sum()) if len(vn) and s.pb.solve_flow else 0.0
            tot_cond += cond
            tot_adv += adv
            rows.append(dict(id=int(eid), type=e["type"], length=float(L[k].sum()), flow=f["type"],
                             heat=hb["type"], volume_out=float(q_vol[k].sum()),
                             heat_in_conduction=cond, heat_in_advection=adv, Fx=Fx, Fy=Fy,
                             mean_T=float((Tg[k] * w).sum(1) @ L[k] / L[k].sum())))
        area = float(m.area.sum())
        g = s.geo
        grad = lambda f: (np.einsum("ea,ega->eg", f[m.conn], g.dNdx), np.einsum("ea,ega->eg", f[m.conn], g.dNdy))
        (ux, uy), (vx, vy) = grad(u), grad(v)
        div_rel = float(np.sqrt(np.sum(g.wd * (ux + vy) ** 2) / max(np.sum(g.wd * (ux ** 2 + uy ** 2 + vx ** 2 + vy ** 2)), 1e-300)))
        src = float(self.ph["Q"]) * area
        speed = np.hypot(u, v).max()
        Lref = float(np.ptp(m.xy, 0).max())
        nu, al = self.problem.nu, self.problem.alpha
        out = dict(edges=rows, area=area, heat_source=src, div_rel=div_rel,
                   mass_imbalance=float(sum(r["volume_out"] for r in rows)),
                   mass_scale=float(np.abs(q_vol).sum() / 2 + 1e-30),
                   energy_imbalance=tot_cond + tot_adv + src,
                   energy_scale=float(sum(abs(r["heat_in_conduction"]) + abs(r["heat_in_advection"])
                                          for r in rows) + abs(src) + 1e-30),
                   max_speed=float(speed), L_ref=Lref,
                   Re=float(speed * Lref / nu) if nu else None,
                   Pe=float(speed * Lref / al) if al else None,
                   T_min=float(T.min()), T_max=float(T.max()),
                   Ra=float(abs(self.problem.beta) * (T.max() - T.min()) * Lref ** 3 / (nu * al)) if self.problem.beta else 0.0,
                   steady=steady, warnings=self.warnings,
                   nodes=int(m.nn), elements=int(m.ne))
        return out


def run(sketch, h, physics, analysis, log=print, progress=None, cancel=None):
    t0 = time.time()
    case = Case(sketch, h, physics)
    log(f"Mesh: {case.mesh.nn} nodes, {case.mesh.ne} triangles, min quality {case.mesh.quality()['min']:.2f}")
    if analysis.get("type", "steady") == "steady":
        U = case.solve_steady(log=log, cancel=cancel)
        frames = [(None, U)]
        rep = case.report(U, steady=True)
    else:
        frames = case.solve_transient(float(analysis["dt"]), float(analysis["t_end"]),
                                      int(analysis.get("save_every", 1)), log=log,
                                      progress=progress, cancel=cancel)
        rep = case.report(frames[-1][1], steady=False)
    rep["wall_time"] = time.time() - t0
    log(f"Done in {rep['wall_time']:.1f}s")
    return case, frames, rep
