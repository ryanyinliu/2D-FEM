"""Stabilised Q1-Q1 Galerkin finite-element solver for 2-D incompressible flow with heat transfer.

Non-dimensional Boussinesq equations on a rectangle (unknowns u, v, p, T at every node):

    du/dt + (u.grad)u = -grad p + nu lap u + beta T g + f
    div u = 0
    dT/dt + div(u T)  = alpha lap T + Q

Weak form: Galerkin + SUPG (momentum, energy) + PSPG (pressure) + LSIC (grad-div).
Steady problems are solved by Newton's method on the fully coupled system;
transient problems with backward Euler (one Newton solve per step).

Sign convention for the discrete residual  R(U) = A(U) U - b :
at a Dirichlet node the residual of an equation equals the *boundary flux into the
domain* that the node carries (the "reaction").  For the energy equation
R_i = int_Gamma N_i alpha dT/dn ds = heat entering through node i.
"""
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as spla

from .element import Geometry

U_, V_, P_, T_ = 0, 1, 2, 3
FIELDS = "uvpT"


class Problem:
    """Physical parameters and boundary conditions.

    velocity_bc    : list of (wall, (u, v) or f(x,y)->(u,v)) -- applied in order, later
                     entries win at corner_cells
    temperature_bc : list of (wall, T)      -- walls not listed are adiabatic (natural BC)
    body_force(x,y)  -> (fx, fy);  heat_source(x,y) -> Q   (optional, used for MMS)
    """

    def __init__(self, nu, alpha, beta=0.0, gravity=(0.0, 1.0),
                 velocity_bc=(), temperature_bc=(), pressure_pin=(0, 0.0),
                 body_force=None, heat_source=None, velocity_bc_fn=None,
                 temperature_bc_fn=None, solve_flow=True, prescribed_velocity=None):
        self.nu, self.alpha, self.beta = nu, alpha, beta
        self.g = np.asarray(gravity, float)
        self.velocity_bc = list(velocity_bc)
        self.temperature_bc = list(temperature_bc)
        self.pressure_pin = pressure_pin
        self.body_force, self.heat_source = body_force, heat_source
        self.velocity_bc_fn, self.temperature_bc_fn = velocity_bc_fn, temperature_bc_fn
        self.solve_flow = solve_flow                  # False -> velocity frozen (energy only)
        self.prescribed_velocity = prescribed_velocity  # callable (x,y)->(u,v) if not solve_flow


class Solver:
    def __init__(self, mesh, problem, ngauss=3, boundary=None):
        """mesh: structured Q1 :class:`Mesh` or unstructured P1 :class:`TriMesh`.
        boundary: optional object with ``assemble(solver, U) -> (A, J, b)`` adding boundary
        integrals (Robin/flux/slip/outflow terms) as global sparse matrices and a vector."""
        self.mesh, self.pb = mesh, problem
        self.geo = mesh.geometry(ngauss) if hasattr(mesh, "geometry") else Geometry(mesh, ngauss)
        self.boundary = boundary
        self.N = mesh.nn
        self.ndof = 4 * self.N
        conn = mesh.conn
        nen = conn.shape[1]
        self._rows = conn[:, :, None].repeat(nen, 2)
        self._cols = conn[:, None, :].repeat(nen, 1)
        self.dir_dofs, self.dir_vals = self._dirichlet()
        self.free_mask = np.ones(self.ndof)
        self.free_mask[self.dir_dofs] = 0.0
        self.history = []

    # ------------------------------------------------------------------ BCs
    def _dirichlet(self):
        m, pb, N = self.mesh, self.pb, self.N
        vals = {}
        if pb.solve_flow:
            for wall, val in pb.velocity_bc:
                nodes = m.walls[wall]
                if callable(val):                # val(x, y) -> (u, v) arrays
                    ub, vb = val(m.xy[nodes, 0], m.xy[nodes, 1])
                else:
                    ub, vb = np.full(len(nodes), val[0]), np.full(len(nodes), val[1])
                for n, a, b in zip(nodes, ub, vb):
                    vals[U_ * N + n], vals[V_ * N + n] = a, b
            if pb.velocity_bc_fn is not None:   # exact (MMS) values on the whole boundary
                bnd = np.concatenate([m.wall_cells, m.corner_cells])
                ub, vb = pb.velocity_bc_fn(m.xy[bnd, 0], m.xy[bnd, 1])
                for n, a, b in zip(bnd, ub, vb):
                    vals[U_ * N + n], vals[V_ * N + n] = a, b
            if pb.pressure_pin is not None:
                node, pval = pb.pressure_pin
                vals[P_ * N + node] = pval
        else:                                   # velocity and pressure fixed everywhere
            if pb.prescribed_velocity is not None:
                ue, ve = pb.prescribed_velocity(m.xy[:, 0], m.xy[:, 1])
            else:
                ue = ve = np.zeros(N)
            for n in range(N):
                vals[U_ * N + n], vals[V_ * N + n], vals[P_ * N + n] = ue[n], ve[n], 0.0
        for wall, Tb in pb.temperature_bc:
            for n in m.walls[wall]:
                vals[T_ * N + n] = Tb
        if pb.temperature_bc_fn is not None:
            bnd = np.concatenate([m.wall_cells, m.corner_cells])
            Tb = pb.temperature_bc_fn(m.xy[bnd, 0], m.xy[bnd, 1])
            for n, t in zip(bnd, Tb):
                vals[T_ * N + n] = t
        d = np.array(sorted(vals), dtype=int)
        return d, np.array([vals[k] for k in d])

    def initial_state(self):
        U = np.zeros(self.ndof)
        U[self.dir_dofs] = self.dir_vals
        return U

    # ------------------------------------------------------- stabilisation
    def _tau(self, ue, ve, diff, dt):
        g = self.geo
        uc, vc = ue.mean(1), ve.mean(1)            # value at the element centre / centroid
        speed = np.hypot(uc, vc)
        # directional element length h_UGN = 2|u| / sum_a |u . grad N_a(centre)|
        # (equals 1/max(|u|/dx, |v|/dy) * |u| for an axis-aligned rectangle)
        s = np.abs(uc[:, None] * g.dNdx_c + vc[:, None] * g.dNdy_c).sum(1)
        with np.errstate(divide="ignore", invalid="ignore"):
            hu = np.where(s > 0, 2 * speed / s, np.sqrt(g.hsq))
        h2 = g.hsq
        inv2 = (2 * speed / hu) ** 2 + (4 * diff / h2) ** 2
        if dt:
            inv2 = inv2 + (2.0 / dt) ** 2
        return 1.0 / np.sqrt(inv2), speed, hu

    # ------------------------------------------------------------ assembly
    def element_blocks(self, U, dt=None, U_old=None):
        """Element matrices A_e (Picard/Oseen form), Newton blocks and element RHS."""
        g, pb, conn, N = self.geo, self.pb, self.mesh.conn, self.N
        Nn, dNdx, dNdy, wd = g.N, g.dNdx, g.dNdy, g.wd
        ue, ve, Te = U[U_ * N:][conn], U[V_ * N:][conn], U[T_ * N:][conn]
        ug = ue @ Nn.T                                   # (ne, ng)
        vg = ve @ Nn.T
        Tg = Te @ Nn.T
        adv = ug[..., None] * dNdx + vg[..., None] * dNdy  # (ne,ng,4)  u.grad N_a

        E = lambda a, b: np.einsum("eg,ega,egb->eab", wd, a, b, optimize=True)
        NN = np.broadcast_to(Nn, dNdx.shape)
        M = E(NN, NN)
        K = E(dNdx, dNdx) + E(dNdy, dNdy)
        C = E(NN, adv)                    # N_a (u.grad N_b)
        S = E(adv, adv)                   # (u.grad N_a)(u.grad N_b)
        Bx, By = E(dNdx, NN), E(dNdy, NN)  # dN_a/dx N_b
        Px, Py = E(dNdx, adv), E(dNdy, adv)  # dN_a/dx (u.grad N_b)
        tr = lambda X: X.transpose(0, 2, 1)

        nu, al, be = pb.nu, pb.alpha, pb.beta
        gx, gy = pb.g
        tm, speed, hu = self._tau(ue, ve, nu, dt)
        tT, _, _ = self._tau(ue, ve, al, dt)
        reh = speed * hu / (2 * nu)
        tc = 0.5 * hu * speed * np.minimum(1.0, reh / 3.0)
        tm3, tT3, tc3 = tm[:, None, None], tT[:, None, None], tc[:, None, None]

        A = {}
        Mdt = M / dt if dt else 0.0
        # time derivative inside the stabilisation residuals (consistent SUPG/PSPG in time):
        # SUPG  tau (u.grad w, du/dt) -> tau/dt C^T ;  PSPG  tau (grad q, du/dt) -> tau/dt B
        Sdt_m = tm3 * tr(C) / dt if dt else 0.0
        Sdt_T = tT3 * tr(C) / dt if dt else 0.0
        if pb.solve_flow:
            mom = C + nu * K + tm3 * S + Mdt + Sdt_m
            A[(0, 0)] = mom + tc3 * E(dNdx, dNdx)
            A[(0, 1)] = tc3 * E(dNdx, dNdy)
            A[(1, 0)] = tc3 * E(dNdy, dNdx)
            A[(1, 1)] = mom + tc3 * E(dNdy, dNdy)
            A[(0, 2)] = -Bx + tm3 * tr(Px)
            A[(1, 2)] = -By + tm3 * tr(Py)
            A[(2, 0)] = tr(Bx) + tm3 * Px + (tm3 * Bx / dt if dt else 0.0)
            A[(2, 1)] = tr(By) + tm3 * Py + (tm3 * By / dt if dt else 0.0)
            A[(2, 2)] = tm3 * K
            if be != 0.0:
                buoy = M + tm3 * tr(C)
                if gx:
                    A[(0, 3)] = -be * gx * buoy
                if gy:
                    A[(1, 3)] = -be * gy * buoy
                A[(2, 3)] = -tm3 * be * (gx * Bx + gy * By)
        A[(3, 3)] = -tr(C) + al * K + tT3 * S + Mdt + Sdt_T   # conservative advection -int grad s.(uT)

        # Newton (Galerkin) linearisation terms
        Jn = {}
        if pb.solve_flow:
            dux, duy = np.einsum("ea,ega->eg", ue, dNdx), np.einsum("ea,ega->eg", ue, dNdy)
            dvx, dvy = np.einsum("ea,ega->eg", ve, dNdx), np.einsum("ea,ega->eg", ve, dNdy)
            W = lambda f: np.einsum("eg,ga,gb->eab", wd * f, Nn, Nn, optimize=True)
            Jn[(0, 0)], Jn[(0, 1)], Jn[(1, 0)], Jn[(1, 1)] = W(dux), W(duy), W(dvx), W(dvy)
            Jn[(3, 0)] = -np.einsum("eg,ega,gb->eab", wd * Tg, dNdx, Nn, optimize=True)
            Jn[(3, 1)] = -np.einsum("eg,ega,gb->eab", wd * Tg, dNdy, Nn, optimize=True)

        # right-hand side
        b = {}
        if pb.solve_flow and pb.body_force is not None:
            fx, fy = pb.body_force(g.xg, g.yg)
            wN = lambda f, Ta: np.einsum("eg,ega->ea", wd * f, Ta)
            b[0] = wN(fx, NN) + tm[:, None] * wN(fx, adv)
            b[1] = wN(fy, NN) + tm[:, None] * wN(fy, adv)
            b[2] = tm[:, None] * (wN(fx, dNdx) + wN(fy, dNdy))
        if pb.heat_source is not None:
            Q = pb.heat_source(g.xg, g.yg)
            b[3] = np.einsum("eg,ga->ea", wd * Q, Nn) + tT[:, None] * np.einsum("eg,ega->ea", wd * Q, adv)
        if dt:
            CT = tr(C)
            for f in ((0, 1, 3) if pb.solve_flow else (3,)):
                old = U_old[f * N:][conn]
                tau = tT3 if f == 3 else tm3
                b[f] = b.get(f, 0.0) + np.einsum("eab,eb->ea", M + tau * CT, old) / dt
            if pb.solve_flow:
                uo, vo = U_old[U_ * N:][conn], U_old[V_ * N:][conn]
                b[2] = b.get(2, 0.0) + np.einsum("eab,eb->ea", tm3 * Bx, uo) / dt + \
                    np.einsum("eab,eb->ea", tm3 * By, vo) / dt
        self._last = dict(M=M, K=K, tau_m=tm, tau_T=tT, tau_c=tc)
        return A, Jn, b

    def _global(self, blocks):
        N = self.N
        r, c, v = [], [], []
        for (fi, fj), Ae in blocks.items():
            r.append((fi * N + self._rows).ravel())
            c.append((fj * N + self._cols).ravel())
            v.append(Ae.ravel())
        return sp.coo_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))),
                             shape=(self.ndof, self.ndof)).tocsr()

    def _global_vec(self, bvec):
        out = np.zeros(self.ndof)
        for f, be in bvec.items():
            np.add.at(out, f * self.N + self.mesh.conn, be)
        return out

    def _assemble(self, U, dt=None, U_old=None, jacobian=True):
        A, Jn, b = self.element_blocks(U, dt, U_old)
        Ag, bg = self._global(A), self._global_vec(b)
        J = Ag + self._global(Jn) if (jacobian and Jn) else Ag
        if self.boundary is not None:
            Ab, Jb, bb = self.boundary.assemble(self, U)
            Ag, J, bg = Ag + Ab, J + Ab + Jb, bg + bb
        return Ag, J, bg

    def residual(self, U, dt=None, U_old=None):
        A, _, b = self._assemble(U, dt, U_old, jacobian=False)
        return A @ U - b

    # --------------------------------------------------------------- solve
    def _newton(self, U, dt=None, U_old=None, tol=1e-10, maxit=40, verbose=False, relax=1.0,
                newton=True, callback=None, chord=False):
        """Newton iteration.  chord=True reuses the LU factorisation of the first Jacobian
        (refactorising only when the update stops shrinking) - much cheaper per time step."""
        I_dir = sp.diags(1.0 - self.free_mask)
        D_free = sp.diags(self.free_mask)
        lu, du_prev, dU_last = None, np.inf, np.full(1, np.inf)
        for it in range(maxit):
            need_J = lu is None or not chord
            Ag, J, bg = self._assemble(U, dt, U_old, jacobian=newton and need_J)
            R = Ag @ U - bg
            rhs = -R * self.free_mask
            rhs[self.dir_dofs] = self.dir_vals - U[self.dir_dofs]
            if need_J:
                J = (D_free @ J + I_dir).tocsc()
                if chord:
                    lu = spla.splu(J)
                    dU = lu.solve(rhs)
                else:
                    dU = spla.spsolve(J, rhs)
            else:
                dU = lu.solve(rhs)
            if chord and not need_J and not (np.linalg.norm(dU) < np.linalg.norm(dU_last)):
                lu = None                   # stale Jacobian made things worse: discard step, refactor
                continue
            dU_last = dU
            U = U + relax * dU
            rn = np.linalg.norm(R * self.free_mask)
            du = np.linalg.norm(dU) / max(np.linalg.norm(U), 1e-30)
            self.history.append((it, rn, du))
            if verbose:
                print(f"    newton {it:2d}  |R|={rn:.3e}  |dU|/|U|={du:.3e}")
            if callback:
                callback(it, rn, du)
            if not np.isfinite(du):
                raise RuntimeError("nonlinear iteration diverged (NaN)")
            if du < tol:
                return U, it + 1
            if chord and du > 0.5 * du_prev:
                lu = None                   # slow contraction: refresh the Jacobian
            du_prev = du
        raise RuntimeError("Newton did not converge")

    def solve_steady(self, U0=None, **kw):
        U = self.initial_state() if U0 is None else U0.copy()
        U[self.dir_dofs] = self.dir_vals
        U, its = self._newton(U, **kw)
        self.U = U
        self.iterations = its
        return U

    def solve_transient(self, U0, dt, nsteps, callback=None, **kw):
        U = U0.copy()
        U[self.dir_dofs] = self.dir_vals
        for n in range(nsteps):
            U, _ = self._newton(U.copy(), dt=dt, U_old=U, **kw)
            if callback:
                callback(n + 1, U)
        self.U = U
        return U

    # ---------------------------------------------------------- utilities
    def fields(self, U=None):
        U = self.U if U is None else U
        N = self.N
        shp = (self.mesh.ny + 1, self.mesh.nx + 1)
        return {f: U[k * N:(k + 1) * N].reshape(shp) for k, f in enumerate(FIELDS)}

    def element_residual(self, U, field=3):
        """Element contributions (ne,4) to the residual of one equation (Picard blocks)."""
        A, _, b = self.element_blocks(U)
        conn, N = self.mesh.conn, self.N
        r = np.zeros(conn.shape)
        for (fi, fj), Ae in A.items():
            if fi == field:
                r += np.einsum("eab,eb->ea", Ae, U[fj * N:][conn])
        if field in b:
            r -= b[field]
        return r
