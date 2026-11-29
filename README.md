# fem2d — 2-D fluid flow & heat transfer with stabilised Q1 finite elements

`fem2d` solves the incompressible Navier–Stokes equations with the Boussinesq energy
equation on rectangles:

- **Elements:** bilinear Q1 for u, v, p, T, with SUPG, PSPG and LSIC stabilisation.
- **Solvers:** Newton's method on the fully coupled system; backward Euler for transient runs.

| File | Contents |
|------|----------|
| `fem2d/mesh.py` | graded structured mesh; node classification into `middle_cell`, `wall_cell`, `corner_cell` |
| `fem2d/element.py` | Q1 shape functions, 3×3 Gauss rule, closed-form element matrices |
| `fem2d/cells.py` | closed-form stencils of every operator for each cell type (typeset in the PDF) |
| `fem2d/solver.py` | weak form, assembly, boundary conditions, Newton and transient solvers |
| `fem2d/post.py` | reactions/heat fluxes, Nusselt number, mass/energy/entropy balance checks |
| `fem2d/benchmarks.py` | reference data: Ghia et al. (1982) and de Vahl Davis (1983) |
| `run_verification.py` | runs all cases and checks; writes `results/` |
| `docs/fem2d_cells.pdf` | theory, cell diagrams and formulas, verification report |

```bash
pip install numpy scipy matplotlib
python3 run_verification.py          # full suite, ~5 min (use --quick for coarse meshes)
python3 docs/make_stencils.py && cd docs && latexmk -pdf fem2d_cells.tex
```

## Minimal example

```python
from fem2d import Mesh, Problem, Solver, post
m = Mesh(64, 64, grading=0.6)
pb = Problem(nu=0.71, alpha=1.0, beta=1e5 * 0.71,                  # Ra = 1e5, Pr = 0.71
             velocity_bc=[(w, (0, 0)) for w in ("top", "bottom", "left", "right")],
             temperature_bc=[("left", 1.0), ("right", 0.0)])
s = Solver(m, pb); s.solve_steady()
print("Nu =", post.wall_heat(s, "left"))
```
