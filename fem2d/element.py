"""Bilinear Q1 reference element, Gauss quadrature and closed-form element matrices."""
import numpy as np

# local node order (counter-clockwise) and reference coordinates
XI_A = np.array([-1.0, 1.0, 1.0, -1.0])
ETA_A = np.array([-1.0, -1.0, 1.0, 1.0])


def gauss_2d(n=3):
    if n == 2:
        p, w = np.array([-1, 1]) / np.sqrt(3.0), np.array([1.0, 1.0])
    elif n == 3:
        p, w = np.array([-np.sqrt(0.6), 0.0, np.sqrt(0.6)]), np.array([5, 8, 5]) / 9.0
    else:
        raise ValueError(n)
    XI, ETA = np.meshgrid(p, p)
    W = np.outer(w, w)
    return XI.ravel(), ETA.ravel(), W.ravel()


def shape(xi, eta):
    """N_a(xi,eta) and derivatives, arrays of shape (ng, 4)."""
    xi, eta = np.atleast_1d(xi)[:, None], np.atleast_1d(eta)[:, None]
    N = 0.25 * (1 + XI_A * xi) * (1 + ETA_A * eta)
    dN_dxi = 0.25 * XI_A * (1 + ETA_A * eta)
    dN_deta = 0.25 * ETA_A * (1 + XI_A * xi)
    return N, dN_dxi, dN_deta


class Geometry:
    """Quadrature data for all (axis-aligned rectangular) elements of a mesh."""

    def __init__(self, mesh, ngauss=3):
        xi, eta, w = gauss_2d(ngauss)
        self.N, dxi, deta = shape(xi, eta)                     # (ng,4)
        dx, dy = mesh.dx[:, None], mesh.dy[:, None]
        self.dNdx = (2.0 / dx)[:, :, None] * dxi[None]           # (ne,ng,4)
        self.dNdy = (2.0 / dy)[:, :, None] * deta[None]
        self.wd = w[None, :] * (dx * dy / 4.0)                   # (ne,ng) weight*detJ
        self.xg = mesh.xc[:, None] + 0.5 * dx * xi[None]
        self.yg = mesh.yc[:, None] + 0.5 * dy * eta[None]
        _, dxi_c, deta_c = shape(0.0, 0.0)                       # derivatives at the centre
        self.dNdx_c = (2.0 / dx) * dxi_c                          # (ne,4)
        self.dNdy_c = (2.0 / dy) * deta_c
        self.hsq = mesh.dx * mesh.dy                              # h^2 used in tau


def stiffness_closed_form(dx, dy):
    """K^e_ab = int grad N_a . grad N_b for a dx-by-dy rectangle."""
    Kx = np.array([[2, -2, -1, 1], [-2, 2, 1, -1], [-1, 1, 2, -2], [1, -1, -2, 2]], float)
    Ky = np.array([[2, 1, -1, -2], [1, 2, -2, -1], [-1, -2, 2, 1], [-2, -1, 1, 2]], float)
    return dy / (6 * dx) * Kx + dx / (6 * dy) * Ky


def mass_closed_form(dx, dy):
    """M^e_ab = int N_a N_b for a dx-by-dy rectangle."""
    return dx * dy / 36.0 * np.array([[4, 2, 1, 2], [2, 4, 2, 1], [1, 2, 4, 2], [2, 1, 2, 4]], float)
