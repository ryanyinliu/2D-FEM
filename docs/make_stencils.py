#!/usr/bin/env python3
"""Generate TikZ stencil diagrams for docs/fem2d_cells.tex straight from fem2d.cells,
so the typeset formulas are the very ones the code is verified against."""
import os
import sys
from fractions import Fraction

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fem2d.cells import stencil_fraction, CELL_KINDS  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "gen")
os.makedirs(OUT, exist_ok=True)
COLORS = {"middle_cell": "midc", "wall_cell": "wallc", "corner_cell": "cornc"}
SCALE = {"stiffness K": "1", "mass M": r"h^2\times", "advection Cx": r"h\times",
         "gradient Gx": r"h\times", "advection Cy": r"h\times", "gradient Gy": r"h\times"}


def frac(q: Fraction):
    if q == 0:
        return "0"
    s = "-" if q < 0 else ""
    q = abs(q)
    return f"{s}{q.numerator}" if q.denominator == 1 else rf"{s}\tfrac{{{q.numerator}}}{{{q.denominator}}}"


def picture(cell, op):
    st = stencil_fraction(op, cell)
    ex, ey = CELL_KINDS[cell]
    xs = [0, 1] if ex else [-1, 0, 1]
    ys = [0, 1] if ey else [-1, 0, 1]
    c = COLORS[cell]
    L = [r"\begin{tikzpicture}[scale=1.55,every node/.style={font=\small}]"]
    # patch elements
    for i in xs[:-1]:
        for j in ys[:-1]:
            L.append(rf"\fill[{c}!18] ({i},{j}) rectangle ({i+1},{j+1});")
    L.append(rf"\draw[gray] ({xs[0]},{ys[0]}) grid ({xs[-1]},{ys[-1]});")
    if ey:
        L.append(rf"\fill[pattern=north east lines,pattern color=black!60] ({xs[0]-0.15},-0.18) rectangle ({xs[-1]+0.15},0);")
        L.append(rf"\draw[very thick] ({xs[0]-0.15},0) -- ({xs[-1]+0.15},0);")
    if ex:
        L.append(r"\fill[pattern=north east lines,pattern color=black!60] (-0.18,-0.18) rectangle (0,1.15);")
        L.append(r"\draw[very thick] (0,-0.15) -- (0,1.15);")
    for i in xs:
        for j in ys:
            v = st.get((i, j), Fraction(0))
            centre = (i, j) == (0, 0)
            L.append(rf"\fill[{'black' if centre else c}] ({i},{j}) circle (1.6pt);")
            L.append(rf"\node[fill=white,inner sep=1pt,rounded corners=1pt,above right] at ({i},{j}) {{${frac(v)}$}};")
    L.append(r"\end{tikzpicture}")
    return "\n".join(L)


for cell in CELL_KINDS:
    for op in ("stiffness K", "mass M", "advection Cx", "gradient Gx"):
        name = f"{cell}_{op.split()[1]}"
        with open(os.path.join(OUT, f"stencil_{name}.tex"), "w") as f:
            f.write(picture(cell, op))

# compact table of all rows (rational) for the appendix
rows = []
for op in ("stiffness K", "mass M", "advection Cx", "advection Cy", "gradient Gx", "gradient Gy"):
    for cell in CELL_KINDS:
        st = stencil_fraction(op, cell)
        ent = ", ".join(rf"$({di},{dj})\!:\!{frac(v)}$" for (di, dj), v in sorted(st.items()) if v != 0)
        rows.append(rf"{op.split()[0]} ${op.split()[1]}$ & \texttt{{{cell.replace('_', chr(92) + '_')}}} & "
                    rf"${SCALE[op]}$ & {ent}\\")
with open(os.path.join(OUT, "stencil_table.tex"), "w") as f:
    f.write("\n".join(rows) + "\n\\bottomrule\n")
print("stencil diagrams written to", OUT)
