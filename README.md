# fem2d — 2-D fluid flow & heat transfer with stabilised finite elements

`fem2d` solves the incompressible Navier–Stokes equations with the Boussinesq energy
equation on rectangles (structured Q1) or on any sketched region (unstructured P1 triangles):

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
| `fem2d/geometry.py` | sketch → closed loops → constrained-Delaunay P1 mesh (`TriMesh`) |
| `fem2d/case.py` | per-edge BCs, edge integrals, steady/transient (BDF2) solves, per-edge report |
| `fem2d/presets.py` | example studies (heated cavity, lid cavity, DFG cylinder, shedding, step, conduction) |
| `app.py`, `static/` | FEM2D Studio browser GUI (stdlib HTTP server + vanilla JS) |
| `tests/gui_e2e.js` | Playwright end-to-end test that drives the GUI |
| `run_verification.py` | runs all cases and checks; writes `results/` |
| `docs/fem2d_cells.pdf` | theory, cell diagrams and formulas, verification report |

## FEM2D Studio (GUI)

```bash
pip install numpy scipy matplotlib triangle
python3 app.py            # open http://localhost:8765
```

1. **Sketch.** Use lines, rectangles, circles, centrepoint arcs and 3-point arcs. Points snap to end points, mid points, centres, quadrants and the grid; lines also snap horizontal/vertical. While a tool is active, type exact input in the command bar:
   - `x, y` places an absolute point;
   - `@dx, dy` is relative to the last point;
   - `@L<deg` is polar, relative to the last point;
   - a single number is a radius, a length, or an arc sweep.

   Contours inside other contours become holes. Open end points are shown in red.
2. **Boundary conditions.** Click any edge (Shift+click to add more) and choose:
   - **Flow:** wall, moving wall, inlet (uniform or parabolic), outlet, or slip.
   - **Heat:** fixed T, heat flux, convection, or insulated.
   - **Local mesh size** (optional), for refining near that edge.
3. **Mesh.** Builds constrained-Delaunay triangles (minimum angle 30°) and shows mesh quality and the middle/wall/corner cell counts.
4. **Solve & results.** Set the physics (ν, α, g·β, gravity, Q, T₀) and choose a steady or transient (BDF2) analysis. Results include:
   - |u|, u, v, p, T and vorticity plots, with streamlines, arrows, isolines and a probe;
   - animation of transient runs;
   - a per-edge report of volume flow, heat flow and wall force, with the mass and energy balances;
   - VTK export for ParaView.

Keys: `S L R C A T` select tools · `F` zooms to fit · `1–4` switch steps · `Esc` ends the current operation · `Ctrl+Z/Y` undo/redo · middle-drag or Space+drag pans · the wheel zooms.

Studies can be saved and opened as `.json` files. The browser also keeps an autosave.

## Verification

```bash
python3 run_verification.py          # full suite, ~5 min (use --quick for coarse meshes)
python3 docs/make_stencils.py && cd docs && latexmk -pdf fem2d_cells.tex
python3 app.py & node tests/gui_e2e.js /tmp   # GUI end-to-end test (needs Playwright)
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
