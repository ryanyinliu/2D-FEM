"""Structured mesh of bilinear (Q1) quadrilateral elements and node ("cell") classification.

Every mesh node is the centre of a nodal *cell* (the support patch of its Q1 basis
function).  Three kinds of cell exist on a rectangular domain:

    middle_cell : interior node, patch of 4 elements
    wall_cell   : node on one wall (not a corner), patch of 2 elements
    corner_cell : node on two walls, patch of 1 element

The classification is used for boundary-condition logic and is verified against the
closed-form stencils in :mod:`fem2d.cells` (see docs/fem2d_cells.pdf).
"""
import numpy as np


def graded_coordinates(n, length=1.0, grading=0.0):
    """n+1 node coordinates on [0, length].

    grading = 0 -> uniform; grading = 1 -> full cosine (Chebyshev-like) clustering
    toward both ends.  Intermediate values blend the two linearly.
    """
    s = np.linspace(0.0, 1.0, n + 1)
    x = (1.0 - grading) * s + grading * 0.5 * (1.0 - np.cos(np.pi * s))
    return length * x


class Mesh:
    WALLS = ("bottom", "right", "top", "left")

    def __init__(self, nx, ny, Lx=1.0, Ly=1.0, grading=0.0):
        self.nx, self.ny, self.Lx, self.Ly = nx, ny, Lx, Ly
        self.x = graded_coordinates(nx, Lx, grading)
        self.y = graded_coordinates(ny, Ly, grading)
        X, Y = np.meshgrid(self.x, self.y)          # shape (ny+1, nx+1)
        self.X, self.Y = X, Y
        self.xy = np.column_stack([X.ravel(), Y.ravel()])
        self.nn = (nx + 1) * (ny + 1)
        self.ne = nx * ny

        # element connectivity, counter-clockwise: (i,j) (i+1,j) (i+1,j+1) (i,j+1)
        I, J = np.meshgrid(np.arange(nx), np.arange(ny))
        I, J = I.ravel(), J.ravel()
        n0 = J * (nx + 1) + I
        self.conn = np.column_stack([n0, n0 + 1, n0 + nx + 2, n0 + nx + 1])
        self.elem_ij = np.column_stack([I, J])
        self.dx = np.diff(self.x)[I]
        self.dy = np.diff(self.y)[J]
        self.xc = 0.5 * (self.x[I] + self.x[I + 1])
        self.yc = 0.5 * (self.y[J] + self.y[J + 1])
        self._classify()

    def node(self, i, j):
        return j * (self.nx + 1) + i

    def _classify(self):
        nx, ny = self.nx, self.ny
        i = np.tile(np.arange(nx + 1), ny + 1)
        j = np.repeat(np.arange(ny + 1), nx + 1)
        on_x = (i == 0) | (i == nx)
        on_y = (j == 0) | (j == ny)
        self.walls = {
            "bottom": np.where(j == 0)[0],
            "top": np.where(j == ny)[0],
            "left": np.where(i == 0)[0],
            "right": np.where(i == nx)[0],
        }
        self.corner_cells = np.where(on_x & on_y)[0]
        self.wall_cells = np.where(on_x ^ on_y)[0]
        self.middle_cells = np.where(~on_x & ~on_y)[0]
        self.cell_type = np.empty(self.nn, dtype=object)
        self.cell_type[self.middle_cells] = "middle_cell"
        self.cell_type[self.wall_cells] = "wall_cell"
        self.cell_type[self.corner_cells] = "corner_cell"
        # number of elements in each node's patch: 4 / 2 / 1
        self.patch_size = np.bincount(self.conn.ravel(), minlength=self.nn)
