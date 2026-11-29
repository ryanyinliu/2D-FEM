"""Closed-form nodal-cell stencils of the Q1 Galerkin operators on a uniform mesh (spacing h).

A Q1 basis function is the tensor product of 1-D hat functions, so every assembled
operator row is a tensor product of 1-D rows.  The 1-D rows differ only between an
interior node and an end node; therefore

    middle_cell = interior(x) (x) interior(y)
    wall_cell   = interior(x) (x) end(y)          (bottom wall shown)
    corner_cell = end(x)      (x) end(y)          (bottom-left corner shown)

Stencils are returned as dicts {(di, dj): coefficient}, the row of the global matrix
belonging to the node at offset (0, 0).  These are the formulas typeset in
docs/fem2d_cells.pdf and they are checked against the assembled matrices by
run_verification.py.
"""
from fractions import Fraction as F

# 1-D rows (coefficients without the h-scaling) for: interior node offsets (-1,0,1),
# end (left/bottom) node offsets (0,1)
ONE_D = {
    #        interior                               end
    "K": ({-1: F(-1), 0: F(2), 1: F(-1)}, {0: F(1), 1: F(-1)}),        # int phi_i' phi_j'   * 1/h
    "M": ({-1: F(1, 6), 0: F(4, 6), 1: F(1, 6)}, {0: F(2, 6), 1: F(1, 6)}),  # int phi_i phi_j  * h
    "D": ({-1: F(-1, 2), 0: F(0), 1: F(1, 2)}, {0: F(-1, 2), 1: F(1, 2)}),   # int phi_i phi_j'  * 1
    "G": ({-1: F(1, 2), 0: F(0), 1: F(-1, 2)}, {0: F(-1, 2), 1: F(-1, 2)}),  # int phi_i' phi_j  * 1
}
H_POWER = {"K": -1, "M": 1, "D": 0, "G": 0}

# 2-D operators as sums of tensor products  (x-factor, y-factor)
OPERATORS = {
    "stiffness K": [("K", "M"), ("M", "K")],     # int grad Na . grad Nb
    "mass M": [("M", "M")],                     # int Na Nb
    "advection Cx": [("D", "M")],               # int Na dNb/dx   (unit x-velocity)
    "advection Cy": [("M", "D")],               # int Na dNb/dy   (unit y-velocity)
    "gradient Gx": [("G", "M")],                # int dNa/dx Nb   (pressure term)
    "gradient Gy": [("M", "G")],                # int dNa/dy Nb
}

CELL_KINDS = {"middle_cell": (0, 0), "wall_cell": (0, 1), "corner_cell": (1, 1)}


def stencil(operator, cell, h=1.0):
    """Return {(di,dj): value} for operator row at a middle/wall/corner cell, spacing h."""
    ex, ey = CELL_KINDS[cell]            # 0 = interior 1-D row, 1 = end 1-D row
    out = {}
    for fx, fy in OPERATORS[operator]:
        rx, ry = ONE_D[fx][ex], ONE_D[fy][ey]
        hp = h ** (H_POWER[fx] + H_POWER[fy])
        for di, cx in rx.items():
            for dj, cy in ry.items():
                out[(di, dj)] = out.get((di, dj), 0.0) + float(cx * cy) * hp
    return out


def stencil_fraction(operator, cell):
    """Exact rational stencil (h = 1) used for typesetting."""
    ex, ey = CELL_KINDS[cell]
    out = {}
    for fx, fy in OPERATORS[operator]:
        for di, cx in ONE_D[fx][ex].items():
            for dj, cy in ONE_D[fy][ey].items():
                out[(di, dj)] = out.get((di, dj), F(0)) + cx * cy
    return out
