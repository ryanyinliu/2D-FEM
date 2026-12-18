# SuperCAD — Architecture, IP Guardrails and Roadmap

*Status: draft for review, no code yet. It lives here on branch `claude/wizardly-cannon-oarh6q` only because the `SuperCAD` repository has not been created yet. It moves to that repository as `docs/PLAN.md` once the repository exists.*

**Decisions taken so far:**

- Desktop application in C++ with Qt and OpenCascade (OCCT).
- Closed-source commercial product.
- The owner holds the rights to Fem3D (`TetrahedralElements/3D-FEM-SolidworksClone`). Its original numerical code may be relicensed and reused. Nothing in Fem3D that imitates SolidWorks is carried over.

> This document is an engineering plan, not legal advice. Before release, IP counsel must sign off on every item marked **⚖ Counsel**.

---

## 1. Goals and non-goals

**Goals**

- A parametric, feature-based part and assembly modeller. A SolidWorks user should find the *workflow* familiar: plane → sketch → constraints → feature → history.
- A UI, terminology, iconography, file format and interaction design that are our own and clearly different from SolidWorks.
- Open exchange formats only: STEP, STL, OBJ and glTF.
- A native format, `.cadproj`.
- A codebase whose provenance can be audited, with every dependency's licence compatible with closed-source sale.

**Non-goals**

- No reading or writing of any Dassault format (`.sldprt`, `.sldasm`, `.slddrw`, `.sldlfp`, eDrawings and so on), and no detection or "helpful message" for those files either.
- No imitation of SolidWorks layout, colours, icons, gestures or command names, even where Fem3D currently does so.
- No pixel or behaviour compatibility with SolidWorks solver quirks.

---

## 2. Findings from the Fem3D audit

Fem3D is about 65,000 lines of C++17. It uses OCCT, Eigen, Qt 6, Gmsh, OpenMP and optionally CUDA, and is GPLv3.

| Finding | Consequence for SuperCAD |
|---|---|
| Licensed **GPLv3**; every commit is authored by an AI assistant (`claude`, 59 commits). | The owner can relicense code they own. Two questions remain open. (a) How far AI-generated code is protected by copyright at all, which matters for *enforcing* your own rights, not for using the code. (b) Confirm that no third-party patches were ever merged. **⚖ Counsel.** The GPL releases already published stay GPL for anyone who has a copy. That is acceptable, but competitors may fork them. |
| Uses SolidWorks terminology throughout. In `src/`: "mate(s)" about 480 times, "PropertyManager" 25, "Pack and Go" 20, "Hole Wizard" 19, "Task Pane" 12, "SmartMates" 12, "Smart Fasteners" 9, "Convert Entities" 8, "Confirmation Corner" 8, "Smart Dimension" 7, plus "FeatureManager" and "CommandManager". | **No UI code, strings, icons or panel logic come across.** `src/ui/` is rewritten from scratch. Model code that is reused gets renamed (see §3.2). |
| Right-drag 4-direction **mouse gestures** (`Viewport::gesture`), an **S-key shortcut bar**, a ✓/✗/pushpin property panel, a confirmation corner, a heads-up view toolbar and breadcrumbs. | All excluded. These are the SolidWorks interaction signatures most likely to be covered by patents or trade dress. |
| Sketch-state colours are black (fully defined), blue (under), red (over) and yellow (dangling), shown with `(-)` / `(+)` tree prefixes. | Replaced by the palette and status labels in §5.3. |
| The native extension `.f3d` collides with **Autodesk Fusion**'s `.f3d`, and the code contains a Fusion-archive detector (`FusionArchive.cpp`). | Dropped. SuperCAD uses `.cadproj` and does not detect other vendors' native files. |
| **Gmsh is GPL.** | It cannot be linked into a closed-source product. Either buy Gmsh's commercial licence or switch to **Netgen** (LGPL-2.1). See §4. |
| The core depends on Qt (`QJsonObject` inside `Document.h`). | SuperCAD's kernel is kept free of Qt (§6.1). That gives a cleaner licence boundary, headless testing and a future SDK. |
| Its numerical code is textbook and its own: damped minimum-norm Gauss–Newton for sketches, Levenberg–Marquardt for assembly constraints, Tet10 FEM, PCG with SIMD and CUDA kernels, BCSR storage, RCM reordering. | Candidates for reuse after a provenance scan (§3.1). |

---

## 3. IP guardrails

### 3.1 Clean-room process

Fem3D is owned code, so this is a provenance-controlled port rather than a strict clean room. Every reused file still goes through four steps:

1. **ScanCode Toolkit scan** of each file before import. No match to GPL, AGPL, LGPL or other copyleft code is allowed, and attribution-only matches (MIT/BSD) go into `THIRD_PARTY_NOTICES`.
2. **Manual review** for SolidWorks-derived names, comments or behaviour. Comments such as "like SolidWorks…" are removed.
3. **Provenance record**: one line in `docs/provenance.csv` giving the file, its Fem3D source commit, the scan result, the reviewer and the date.
4. **Spot-check with GitHub code search** on unusual kernels (SIMD, CUDA, shader code) for verbatim copies of restrictively licensed code.

New code follows the same scan in CI (§8).

### 3.2 Terminology map (enforced by a CI lint)

| Do not use (SolidWorks-branded or associated) | SuperCAD term |
|---|---|
| FeatureManager Design Tree | **History Tree** (parts) / **Model Tree** (assemblies) |
| CommandManager | **Action Bar** |
| PropertyManager | **Inspector** |
| ConfigurationManager / Design Table | **Variants**, plus a **Parameter Sheet** (a spreadsheet of parameters per variant) |
| Mates, SmartMates, Mate Reference | **Joints**, **Auto-joint**, **Joint anchor** |
| Hole Wizard | **Hole** feature (standard hole types) |
| Smart Dimension | **Dimension** tool |
| Convert Entities | **Project Geometry** |
| Pack and Go | **Export Bundle** |
| Smart Fasteners / Toolbox | **Fastener Library** |
| Task Pane | **Library Panel** |
| Confirmation Corner | none: confirm with Enter, Esc or the Inspector's footer buttons |
| Instant3D | **Direct handles** (⚖ Counsel: check the patent position before shipping drag handles) |
| eDrawings, SpeedPak, Large Design Review, PhotoView | do not implement any equivalent under a similar name |
| `D1@Sketch1` naming | `Sketch1.d1` (dot paths, as in normal expression languages) |
| Rebuild (Ctrl+B) | **Recompute** |
| Rollback bar | **History marker** |

The lint (`tools/lint_terms.py`) fails CI if a banned term appears in source, strings, translations, docs or icon names.

### 3.3 Interaction design

- **Allowed (industry-standard ergonomics):** middle-drag orbit, Shift+middle or Ctrl+middle pan, wheel zoom to the cursor, Ctrl+Z / Ctrl+Y / Ctrl+S, Esc to cancel, Delete, F to fit, numeric-keypad views, a command palette (Ctrl+K, as in IDEs), and rebindable hotkeys.
- **Excluded:** radial or directional mouse-gesture wheels, an S-key pop-up toolbar, a spacebar orientation dialog, a selection-breadcrumb strip, a heads-up toolbar floating at the top of the viewport, and the ✓/✗/pushpin panel header.
- Orientation uses an original **navigation gizmo**: a labelled axis tripod with clickable view chips, not a cube.

### 3.4 Patent and trademark clearance

This environment cannot reach USPTO or Google Patents, so these searches are tasks for the owner and counsel:

1. **Patents (⚖ Counsel).** Search Google Patents and USPTO Patent Public Search for `assignee:"Dassault Systemes"` and `assignee:"SolidWorks"` together with the keywords below, then record each hit and the design-around in `docs/ip/patent-log.md`:
   - gesture, mouse gesture, radial menu
   - sketch, relation, constraint inference
   - drag handle, direct editing
   - feature tree, rollback
   - mate, assembly constraint
   - configuration, design table
   - lightweight component, large assembly
2. **Trademarks.** Search the USPTO Trademark database (and EUIPO/WIPO for export markets) for:
   - **"SuperCAD"** itself (there may be earlier marks);
   - the `.cadproj` extension;
   - every Action Bar command name.
3. **Re-check before each major release.**

### 3.5 File formats

- **Native `.cadproj`:** a ZIP container holding `manifest.json`, `document.json` (feature history, parameters, variants), `brep/*.brep` (an OCCT BRep cache, rebuilt if missing), `thumb.png` and `notices.txt`. The schema is versioned with forward-migration functions.
- **Import:** STEP (AP203/AP214/AP242), STL, OBJ, glTF 2.0, plus IGES via OCCT if wanted (an open, published standard).
- **Export:** STEP AP242, STL, OBJ, glTF 2.0 (`.glb`), DXF for flat patterns and drawings, PDF for drawings.

---

## 4. Third-party licence inventory

| Component | Licence | Use in closed-source product | Action |
|---|---|---|---|
| OpenCascade (OCCT) 7.8+ | LGPL-2.1 with OCCT exception | ✅ with dynamic linking | Ship the DLLs and the licence text |
| Qt 6 | LGPL-3.0 or commercial | ✅ with LGPL dynamic linking (users must be able to relink), or buy a commercial licence | Decision D2 |
| Eigen 3.4 | MPL-2.0 | ✅ | Keep the notice |
| Gmsh | **GPL-2.0+** | ❌ unless a commercial licence is bought | Decision D3: Netgen (LGPL-2.1) or a commercial Gmsh licence |
| Netgen | LGPL-2.1 | ✅ with dynamic linking | Candidate replacement |
| OpenMP runtime (LLVM libomp / MSVC) | Apache-2.0 with LLVM exception / MSVC redistributable | ✅ | — |
| CUDA runtime | NVIDIA EULA (redistributable) | ✅ | Optional, phase 6 |
| Lucide icons | ISC | ✅ | Optional; the default plan is our own geometric SVGs |
| Inter / JetBrains Mono fonts | OFL-1.1 | ✅ | UI and monospace fonts |

---

## 5. UI design

### 5.1 Layout: one unified left dock with contextual floating panels

```
┌──────────────────────────────────────────────────────────────────────┐
│ ◆ SuperCAD   File  Edit  View  Insert  Tools  Help      ⌘K Search…   │  title + menus + command palette
├──────────────────────────────────────────────────────────────────────┤
│ [ Sketch ] [ Solid ] [ Surface ] [ Assemble ] [ Inspect ]  │ icons…  │  Action Bar: mode chips, then that mode's tools
├───────────────┬──────────────────────────────────────────────────────┤
│ ▾ History     │                                                      │
│   ⌂ Origin    │                                                      │
│   ▭ Sketch1   │              3-D viewport                            │
│   ⬒ Extrude1  │                                       ┌────────────┐ │
│   ⋯           │                                       │ Inspector  │ │  floats next to the selection;
│ ─ ─ ─ ─ ─ ─ ─ │                                       │ (feature   │ │  can be docked into the left dock
│ ▾ Parameters  │                                       │  params)   │ │
│   width = 40  │                                       └────────────┘ │
│ ▾ Selection   │   navigation gizmo ⟂                                 │
├───────────────┴──────────────────────────────────────────────────────┤
│ status: Sketch1 · 2 DOF free · units mm · 60 fps        messages ▲   │
└──────────────────────────────────────────────────────────────────────┘
```

- **Left dock:** collapsible sections for History, Parameters, Selection, and Library in assemblies. The Inspector can also dock here as a tab.
- **Inspector:** floats by default, anchored near the active selection. It shows a live preview, and Apply and Cancel sit in its footer.
- **Action Bar:** a single row. Mode chips on the left; the right side changes with the mode. Each button shows an icon with its label as a tooltip, or icon plus label on wide screens.

### 5.2 Palette (original; avoids SolidWorks' blue-and-yellow icon style)

| Token | Dark | Light | Use |
|---|---|---|---|
| `bg/base` | `#0F172A` slate-900 | `#F8FAFC` slate-50 | window |
| `bg/panel` | `#1E293B` slate-800 | `#FFFFFF` | docks and panels |
| `fg/text` | `#E2E8F0` | `#0F172A` | text |
| `accent/primary` | `#6366F1` indigo-500 | `#4F46E5` indigo-600 | active tool, selection |
| `accent/hover` | `#818CF8` | `#6366F1` | hover pre-highlight |
| `accent/ok` | `#10B981` emerald-500 | `#059669` | fully constrained, success |
| `warn` | `#F59E0B` amber-500 | `#D97706` | warnings |
| `error` | `#F43F5E` rose-500 | `#E11D48` | errors, conflicts |
| `viewport/bg` | `#0B1220` to `#1E293B` gradient | `#E2E8F0` to `#F8FAFC` | 3-D background |

### 5.3 Sketch-state display

Each state always shows a **text badge** as well as a colour, for colour-blind users and to avoid a mere colour-swap of SolidWorks' convention.

| State | Curve colour | Badge |
|---|---|---|
| Free (has DOF) | `fg/text` at 70 %, with small DOF arrows at free points | `3 DOF` |
| Locked (fully constrained) | `accent/ok` | `Locked` |
| Conflicting (over-constrained or inconsistent) | `error`, with the conflicting constraints listed | `Conflict` |
| Broken reference | `warn`, dashed | `Broken ref` |

### 5.4 Icons

Original geometric SVGs on a 24 px grid with a 1.75 px stroke, monochrome in `fg/text` plus one `accent/primary` highlight stroke. They are generated from a small icon DSL (`tools/icons/*.yaml` → SVG) so the drawing intent is documented. Lucide (ISC) covers generic actions such as save, undo and search.

---

## 6. Software architecture

### 6.1 Layers

```
 app/        Qt Widgets + QOpenGLWidget (or QRhi) shell, Inspector forms, Action Bar, themes
   │  (depends on)
 ui-core/    command framework, undo stack, selection model, tool state machines   (Qt Core only)
   │
 kernel/     NO Qt. C++20. The library that ships as the future SDK.
   ├─ doc/        Document, FeatureGraph, Parameters/Expressions, Variants, .cadproj IO (nlohmann/json, MIT)
   ├─ sketch/     2-D geometry, constraint graph, solver, DOF analysis
   ├─ model/      feature implementations on OCCT (extrude, revolve, sweep, loft, fillet, chamfer, shell, hole, pattern, mirror, boolean)
   ├─ naming/     persistent topological naming (geometric signatures + feature lineage)
   ├─ assembly/   components, joints, joint solver, interference
   ├─ exchange/   STEP / STL / OBJ / glTF
   └─ sim/        (phase 6) mesher adapter, FEM solvers ported from Fem3D
 cli/        headless `supercad-cli`: recompute, convert, self-test, fuzz
 tests/      Catch2 (BSL-1.0) unit tests, golden-model regression tests
```

### 6.2 Document and recompute model

- **FeatureGraph:** a directed acyclic graph of features. A feature has inputs (references to edges, faces, planes or sketches through *persistent names*), parameters (expressions) and outputs (shapes plus named sub-shapes).
- **Recompute:** topological order, starting from the first dirty feature (Fem3D's partial-replay idea, reimplemented). Per-feature results are cached and keyed by a hash of the inputs.
- **History marker:** recompute stops at the marker, and features below it are greyed out.
- **Parameters:** a named parameter table with expressions (`width*2 + 5 mm`) parsed by a small Pratt parser with unit-aware arithmetic. Cycles are rejected with the chain shown.
- **Variants:** override sets on top of the base parameter values and the suppression state, edited as a sheet.
- **Undo:** command pattern over the document model (not over shapes). Each command is serialisable, which also gives macro recording.

### 6.3 Persistent naming (the hard problem)

This is the textbook approach and avoids vendor-specific schemes. Every generated sub-shape gets a name made of:

1. the generating feature's ID;
2. its generation role (for example "side face from sketch edge `e7`" or "cap face top");
3. a geometric signature (surface type, normal or axis, area and centroid, rounded).

After a recompute, references are resolved first by lineage (OCCT `BRepAlgoAPI` history: `Generated` / `Modified`) and then by best signature match. If the match is ambiguous, the reference becomes `Broken ref` instead of jumping silently. Fem3D's stable-ID code is a starting point (subject to §3.1).

### 6.4 Sketch constraint solver

- **Variables:** point coordinates, radii and angles.
- **Constraints:** coincident, horizontal, vertical, parallel, perpendicular, tangent, equal, concentric, midpoint, symmetric, point-on-curve, fix, plus distance, angle, radius and diameter dimensions.
- **Decomposition:** the constraint graph is split into connected components, and rigid clusters are solved first (standard graph decomposition).
- **Solver:** Newton–Raphson with an analytic Jacobian. If that fails, it falls back to damped minimum-norm Gauss–Newton / Levenberg–Marquardt, which leaves unconstrained geometry still. Fem3D's `runLM` is the reference implementation. SuperCAD replaces its finite-difference Jacobian with analytic derivatives for speed and robustness.
- **DOF and conflict analysis:** the rank of the Jacobian (QR with column pivoting, SVD for diagnostics) gives the free DOF, which free points can move (null-space vectors give the DOF arrows), and the redundant or conflicting constraint sets, found from the left null space and reported by name.
- **Dragging:** minimum-norm step towards the cursor target, then a re-solve.

### 6.5 Assembly joints

Each component is a rigid body with an SE(3) pose (quaternion plus translation; Lie-algebra increments in the solver).

| Category | Joints |
|---|---|
| Joints | Rigid, Revolute, Slider, Cylindrical, Planar, Ball, Pin-slot |
| Geometric constraints | flush (coincident faces), aligned (parallel), square (perpendicular), coaxial, offset, angle, tangent |
| Couplings | gear ratio, rack-and-pinion, screw lead |

- **Solver:** Levenberg–Marquardt on the stacked residuals, adapted from Fem3D's assembly solver and renamed.
- **Diagnostics:** remaining DOF per component, plus detection of redundant and conflicting joints.

### 6.6 Rendering and picking

- Rendering uses OCCT tessellation into our own OpenGL 4.1 core renderer, or Qt RHI, which also gives Vulkan, D3D and Metal. We do not use OCCT's `AIS` layer, so the look is entirely our own.
- Picking uses an ID buffer with face, edge and vertex filters (the technique Fem3D uses, reimplemented in the new renderer).
- Shading: smooth within each face and sharp across face boundaries, an edge overlay, a section plane with caps, and SSAO as an option.

---

## 7. Roadmap

Each milestone ends with a tagged build, a green CI run (Linux and Windows) and a demo script.

| # | Milestone | Scope | Exit criteria |
|---|---|---|---|
| **M0** | Foundations | Repo, CMake + vcpkg, CI (Linux GCC/Clang, Windows MSVC), ScanCode and term-lint jobs, licence inventory, `.cadproj` schema v0, theme tokens, icon DSL, empty app shell with dock, Action Bar, viewport, navigation and command palette | The shell opens on both OSes; CI blocks on licence or term violations |
| **M1** | Sketcher | Planes and origin, sketch tools (line, polyline, rectangle, circle, arcs, spline, slot, polygon, construction lines, trim, extend, offset, mirror), all constraints and dimensions of §6.4, DOF and conflict UI, Project Geometry | Over 300 solver unit tests; the dragging benchmark solves 200-entity sketches in under 5 ms |
| **M2** | Core solids | Extrude and revolve (add and cut, with end conditions), fillet, chamfer, shell, draft, hole (standard types), linear and circular patterns, mirror, booleans; History Tree with reorder, suppress and history marker; Parameters and expressions; persistent naming; `.cadproj` save and load; STEP/STL/OBJ/glTF I/O | 30 golden models recompute identically after a save and reload, and after a parameter edit that changes topology |
| **M3** | Advanced modelling | Sweep and loft (with guides), ribs, reference planes, axes and points, measure, mass properties, section view, surfaces (extrude, revolve, loft, offset, trim, knit, thicken), Variants and Parameter Sheet | Feature coverage parity checklist (generic CAD features) |
| **M4** | Assemblies | Insert components (linked or embedded), joints (§6.5), drag with live solve, explode steps, interference check, BOM to CSV, Fastener Library | A five-component mechanism example solves and drags at 60 fps |
| **M5** | Drawings | 2-D sheets, projected, section and detail views, hidden-line removal (OCCT HLR), dimensions, GD&T frames, BOM table, PDF and DXF export | ISO and ANSI templates; views stay associative after a model edit |
| **M6** | Simulation (optional, port from Fem3D) | Mesher adapter (Netgen or licensed Gmsh), linear static, thermal, modal; results viewer; CPU SIMD and CUDA solvers ported after provenance review | Analytic benchmarks (cantilever, thick cylinder, plate with hole) within 2 % |
| **M7** | Commercial readiness | Installer (MSI/MSIX, signed), licence activation, crash reporting (opt-in), auto-update, documentation, accessibility pass, **IP sign-off (§3.4)** | Counsel sign-off; release-candidate soak test |

**Fem3D reuse map** (each file subject to §3.1):

| Fem3D area | Plan |
|---|---|
| `fem/`, `simd/`, `gpu/`, `mesh/` | Port in M6. The mesher is swapped away from Gmsh. |
| `cad/StepIO`, `Healing`, `Topology` | Port in M2 and M3, with Qt removed. |
| `cad/Sketch` (solver) | Reference for M1. Rewritten with analytic Jacobians. |
| `core/Assembly` (LM solver) | Reference for M4. Renamed to joints. |
| `core/Expression`, `Units` | Port in M2. |
| `cad/Gears`, `Fasteners`, `HoleWizard` data | Port after counsel review of how standards tables (ISO/ANSI) are reproduced. |
| `ui/*`, `Icons*`, `Theme`, `MainWindow*`, `Panels`, `FusionArchive`, `Templates` text | **Do not port.** |
| CAM, Plastics, KiCad, sheet metal, weldments, routing, mold tools | Out of scope until after M7. |

---

## 8. Quality, testing and CI

- **Unit tests:** Catch2 for the solver, expressions, naming and I/O round-trips.
- **Golden-model tests:** `.cadproj` → recompute → compare volume, area, face count and a signature hash.
- **Fuzzing:** corrupted `.cadproj` and STEP input (libFuzzer on Clang and in CI).
- **UI smoke test:** a scripted run of every command with nothing selected, a face selected and an edge selected; dialogs both cancelled and accepted. This is Fem3D's idea, reimplemented.
- **Sanitisers:** ASan and UBSan on Linux CI.
- **Compliance jobs:**
  - `scancode --license --copyright` over `src/`; fail on copyleft;
  - `tools/lint_terms.py`, the banned-terms list from §3.2;
  - a dependency SBOM (SPDX) generated for each release.

---

## 9. Open decisions

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Repository owner: personal account or `TetrahedralElements` org | Org account, to keep company IP together |
| D2 | Qt licence: LGPL dynamic linking or commercial | LGPL with dynamic linking until revenue justifies the commercial licence |
| D3 | Mesher: Netgen or commercial Gmsh | Netgen first; it can be revisited in M6 |
| D4 | Renderer: raw OpenGL 4.1 or Qt RHI | Qt RHI (one backend layer, future-proof on macOS) |
| D5 | Target OS for v1 | Windows first, with a Linux CI build from day 1; macOS later |
| D6 | Is the product name "SuperCAD" cleared? | Trademark search before any public use (§3.4) |
| D7 | Simulation (M6) in v1 or as a later add-on | A later add-on keeps v1 smaller and faster to ship |

---

*Next step after approval:* create the `SuperCAD` repository and implement **M0**.
