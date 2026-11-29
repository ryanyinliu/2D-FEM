"""Post-processing: wall fluxes (consistent reactions), conservation and thermodynamic checks."""
import numpy as np
from scipy.interpolate import RegularGridInterpolator

from .solver import U_, V_, P_, T_


def reactions(solver, U=None):
    """Full residual R = A(U)U - b without boundary conditions (boundary fluxes at Dirichlet dofs)."""
    U = solver.U if U is None else U
    return solver.residual(U)


def wall_heat(solver, wall, R=None):
    """Heat entering the domain through a wall:  sum_i R_T,i  over the wall nodes."""
    R = reactions(solver) if R is None else R
    return R[T_ * solver.N + solver.mesh.walls[wall]].sum()


def cut_heat_fluxes(solver, U=None):
    """Consistent heat flux crossing every vertical grid line x = x_k (left -> right).

    Q(x_k) = - sum_{nodes on the cut} (residual of the sub-domain {x < x_k}).
    Exactly equal to the heat entering through the left wall for a converged solution
    (discrete first law on every sub-domain)."""
    U = solver.U if U is None else U
    m = solver.mesh
    re = solver.element_residual(U, field=T_)
    out = []
    for k in range(1, m.nx):
        left = m.elem_ij[:, 0] < k
        acc = np.zeros(m.nn)
        np.add.at(acc, m.conn[left].ravel(), re[left].ravel())
        cut = np.array([m.node(k, j) for j in range(m.ny + 1)])
        out.append(-acc[cut].sum())
    return m.x[1:-1], np.array(out)


def line_mass_fluxes(solver):
    """Largest net volume flux through any interior vertical or horizontal grid line,
    normalised by the circulating flow rate psi_max - psi_min (exact line integrals of
    the bilinear field).  Zero for an exactly mass-conserving solution."""
    F = solver.fields()
    x, y = solver.mesh.x, solver.mesh.y
    qx = np.trapezoid(F["u"], y, axis=0)[1:-1]
    qy = np.trapezoid(F["v"], x, axis=1)[1:-1]
    psi = stream_function(solver)
    return np.max(np.abs(np.concatenate([qx, qy]))) / (psi.max() - psi.min())


def divergence_norm(solver):
    """||div u||_L2 / ||grad u||_L2."""
    g, conn, N, U = solver.geo, solver.mesh.conn, solver.N, solver.U
    ue, ve = U[U_ * N:][conn], U[V_ * N:][conn]
    ux = np.einsum("ea,ega->eg", ue, g.dNdx); uy = np.einsum("ea,ega->eg", ue, g.dNdy)
    vx = np.einsum("ea,ega->eg", ve, g.dNdx); vy = np.einsum("ea,ega->eg", ve, g.dNdy)
    div = np.sqrt(np.sum(g.wd * (ux + vy) ** 2))
    grad = np.sqrt(np.sum(g.wd * (ux ** 2 + uy ** 2 + vx ** 2 + vy ** 2)))
    return div / grad


def dissipation(solver):
    """Viscous dissipation  Phi = nu int |grad u|^2."""
    g, conn, N, U = solver.geo, solver.mesh.conn, solver.N, solver.U
    tot = 0.0
    for f in (U_, V_):
        e = U[f * N:][conn]
        tot += np.sum(g.wd * (np.einsum("ea,ega->eg", e, g.dNdx) ** 2 +
                              np.einsum("ea,ega->eg", e, g.dNdy) ** 2))
    return solver.pb.nu * tot


def buoyancy_work(solver):
    """Rate of work of the buoyancy force  W = beta int T (g.u)."""
    g, conn, N, U, pb = solver.geo, solver.mesh.conn, solver.N, solver.U, solver.pb
    ug = U[U_ * N:][conn] @ g.N.T
    vg = U[V_ * N:][conn] @ g.N.T
    Tg = U[T_ * N:][conn] @ g.N.T
    return pb.beta * np.sum(g.wd * Tg * (pb.g[0] * ug + pb.g[1] * vg))


def lid_power(solver, R=None, wall="top"):
    """Power delivered by a moving wall = sum of velocity reactions times wall velocity."""
    R = reactions(solver) if R is None else R
    N, n = solver.N, solver.mesh.walls[wall]
    U = solver.U
    return np.sum(R[U_ * N + n] * U[U_ * N + n] + R[V_ * N + n] * U[V_ * N + n])


def entropy_balance(solver, T_ref, R=None):
    """Second law with absolute temperature T_abs = T + T_ref.

    Returns (S_gen_volume, S_out_boundary):
        S_gen = int alpha |grad T|^2 / T_abs^2 dOmega        (>= 0 pointwise)
        S_out = - sum_i R_T,i / T_abs,i over Dirichlet T nodes (net entropy outflow)
    In steady state the two must agree."""
    R = reactions(solver) if R is None else R
    g, conn, N, U, pb = solver.geo, solver.mesh.conn, solver.N, solver.U, solver.pb
    Te = U[T_ * N:][conn]
    Tg = Te @ g.N.T + T_ref
    Tx = np.einsum("ea,ega->eg", Te, g.dNdx)
    Ty = np.einsum("ea,ega->eg", Te, g.dNdy)
    s_gen = pb.alpha * np.sum(g.wd * (Tx ** 2 + Ty ** 2) / Tg ** 2)
    d = solver.dir_dofs[solver.dir_dofs >= T_ * N]
    s_out = -np.sum(R[d] / (U[d] + T_ref))
    return s_gen, s_out


def interpolator(solver, field):
    F = solver.fields()[field]
    return RegularGridInterpolator((solver.mesh.y, solver.mesh.x), F)


def stream_function(solver):
    """psi(x,y) = int_0^y u dy'  (exact for the bilinear field along grid lines)."""
    from scipy.integrate import cumulative_trapezoid
    u = solver.fields()["u"]
    return cumulative_trapezoid(u, solver.mesh.y, axis=0, initial=0.0)


def l2_errors(solver, exact, field):
    """L2 error and H1 semi-norm error of a nodal field versus exact(x,y) -> (f, fx, fy)."""
    g, conn, N, U = solver.geo, solver.mesh.conn, solver.N, solver.U
    k = "uvpT".index(field)
    e = U[k * N:][conn]
    fh = e @ g.N.T
    fx = np.einsum("ea,ega->eg", e, g.dNdx)
    fy = np.einsum("ea,ega->eg", e, g.dNdy)
    f, gx, gy = exact(g.xg, g.yg)
    if field == "p":            # pressure defined up to a constant
        vol = g.wd.sum()
        fh = fh - np.sum(g.wd * fh) / vol
        f = f - np.sum(g.wd * f) / vol
    l2 = np.sqrt(np.sum(g.wd * (fh - f) ** 2))
    h1 = np.sqrt(np.sum(g.wd * ((fx - gx) ** 2 + (fy - gy) ** 2)))
    return l2, h1
