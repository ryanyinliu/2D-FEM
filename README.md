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
| `app.py`, `static/index.html`, `static/remote.js` | FluidSim 2D browser GUI and its client for the solver server |
| `fem2d/compat.py` | translates GUI sketch JSON (signed arcs, `flowVal`/`heatVal`) into fem2d cases |
| `tests/gui_e2e.js` | Playwright end-to-end test of the GUI (desktop + phone, steady + transient) |
| `tests/shedding_benchmark.py` | DFG 2D-2 vortex-shedding benchmark (Strouhal number, lift/drag) |
| `run_verification.py` | runs all cases and checks; writes `results/` |
| `docs/guide/fluidsim_setup_guide.pdf` | step-by-step setup guide with annotated screenshots (regenerate: `node docs/guide/capture.js && python3 docs/guide/annotate.py`, then `latexmk -pdf`) |
| `docs/fem2d_cells.pdf` | theory, cell diagrams and formulas, verification report |

## FluidSim 2D (GUI)

```bash
pip install numpy scipy matplotlib triangle
python3 app.py            # open http://localhost:8765  (works on phones and desktops)
```

The interface is a touch-first single page (`static/index.html`) with four tabs:

1. **Sketch.** Draw with Line (chains; tap the first point or *Close shape*), Rectangle, Circle, Center arc (CCW/CW toggle) and 3-pt arc.
   - Press and drag to aim with the magnifier.
   - Points snap to end, mid and centre points, the grid (auto or a fixed step) and horizontal/vertical alignment.
   - **Type XY** places exact points: absolute, Δx/Δy, length & angle, or a circle radius.
   - Red rings mark open ends. A contour inside another contour is a hole.
2. **Boundary.** Tap an edge and set:
   - **Flow:** wall, moving wall (Ux, Uy), inlet (uniform or parabolic), outlet, or slip.
   - **Heat:** insulated, temperature, flux, or convection (h, T∞).
   - Optionally a local element size, and exact geometry values. *Edge list* and *Multi-select* help with small or many edges.
3. **Solve.** *Physics* sets ν, κ, g·β, gravity, Q, mesh size h, and **Steady / Transient (BDF2)** with Δt, end time and save interval. *Mesh* shades wall cells orange and corner cells red.
4. **Results.** Switch between |u|, u, v, p, ω and T; toggle streamlines and the mesh; tap to probe. In transient runs, step or play through the frames. *Summary* shows the DOF count, timing, cell counts, net mass outflow, the energy balance and per-edge forces and heat flows.

The ☰ menu has examples, named saves (browser storage), JSON import/export and the help sheet.

**Entering points, vectors and interpolating results:**
- **Type XY** places a point as *x, y*, polar *r, θ*, length & angle, Δx/Δy, or *between two points* (fraction t).
- **Vectors:** moving-wall velocity as components or magnitude & direction; inlet flow normal to the edge or at an angle θ; gravity by direction vector or angle.
- **Colours & pictures:** vivid colour maps with Vibrance, a dark or light background, and render quality. **Picture** saves PNGs at Screen, 1080p, 1440p, 4K or 8K resolution.
- **Arrows & Display:** velocity (or heat-flux −κ∇T) arrows whose length, thickness and opacity grow with magnitude. **Display** sets arrow density, size, length mode and colour, plus the colour map, bands, isolines and range. The whole domain stays drawn while you pan or zoom.
- **Results:** **Probe XY** interpolates all fields at typed coordinates. **Line** samples a field along A→B, with a plot, statistics, the flow rate ∫u·n ds and a CSV copy.

**Mesh refinement (Solve → Refine):**
- global size and growth rate;
- re-entrant corners refined automatically, with radial grading h = ratio·h + g·r;
- circle and box refinement regions;
- singularity points with radius-dependent size h0 + g·r;
- per-edge sizes.

The Python mesher (`fem2d/geometry.py`, `SizeField`) applies the same size field as the app. It grades the boundary sampling and refines Triangle's triangles until each one meets the local size.

**Tablet mode:** on wide screens, sheets dock beside the drawing. Mouse:
- hover highlight and coordinates;
- wheel zoom;
- middle-, right- or Space-drag pan;
- window and crossing box select;
- Shift + click to add to the selection;
- right-click to cancel.

Keyboard shortcuts cover every tool; press **?** in the app for the list.

**Function verification:** `docs/FluidSim2D-Verification.pdf` (built in the fluidsim2d-android repository). It checks every GUI function with a figure each, on both the phone app and this web version.

**Engineering reference:** `docs/FluidSim2D-Engineering.pdf`: equations, discretisation, algorithms and diagrams.

The GUI files (`static/js/{geometry,examples,render,app}.js`, `static/css/app.css`) are shared verbatim with the Android app (`fluidsim2d-android/www`). Run `python3 tools/sync_gui.py ../fluidsim2d-android` to update them. Only `static/remote.js` differs: it connects the GUI to this Python solver and adds transient analysis.

The GUI's default numerics run in the browser (the same P2–P1 engine as the Android app: areas, materials, conjugate heat transfer, all boundary conditions). Under Physics → Solver engine, a single-fluid non-dimensional model can instead run on the Python server, which adds transient analysis. `static/remote.js` sends the sketch to `app.py`. `fem2d/compat.py` translates it, and fem2d meshes it with Triangle and solves the stabilised P1 FEM (`fem2d/case.py`).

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
