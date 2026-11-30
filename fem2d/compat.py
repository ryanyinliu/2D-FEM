"""Translate FluidSim-2D GUI sketches (static/index.html) to fem2d case input.

GUI JSON (``Sketch.toJSON`` plus explicit ids)::

    {"physics": {"nu", "kappa", "beta", "gdir", "Q", "Tref", "solveFlow", "solveHeat", "h"},
     "entities": [{"id", "kind": "line", "p0", "p1", "bc", "h"},
                  {"id", "kind": "arc", "c", "r", "a0", "sweep", "bc", "h"},   # sweep signed
                  {"id", "kind": "circle", "c", "r", "bc", "h"}]}
    bc = {"flow": wall|moving|inlet|outlet|slip, "flowVal": [a, b],
          "heat": insulated|temperature|flux|convection, "heatVal": [a, b]}

flowVal: moving -> wall velocity (Ux, Uy); inlet -> (U, 1 = parabolic / 0 = uniform[, angle deg]).
heatVal: temperature -> (T,); flux -> (q,); convection -> (h, T_inf).
"""
import math

DEFAULT_PHYSICS = dict(nu=0.01, kappa=0.01, beta=0.0, gdir=[0.0, -1.0], Tref=0.0, Q=0.0,
                       solveFlow=True, solveHeat=True, h=0.05)


def _bc(bc):
    bc = bc or {}
    fv = list(bc.get("flowVal") or bc.get("flow_val") or [0, 0]) + [0, 0]
    hv = list(bc.get("heatVal") or bc.get("heat_val") or [0, 0]) + [0, 0]
    ft, ht = bc.get("flow", "wall"), bc.get("heat", "insulated")
    flow = {"type": ft}
    if ft == "moving":
        flow["U"] = [float(fv[0]), float(fv[1])]
    elif ft == "inlet":
        flow.update(speed=float(fv[0]), profile="parabolic" if float(fv[1]) == 1 else "uniform")
        raw = (bc.get("flowVal") or bc.get("flow_val") or [])
        if len(raw) > 2 and raw[2] is not None and raw[2] != "":
            flow["angle"] = float(raw[2])                 # explicit inflow direction (deg from +x)
    heat = {"type": ht}
    if ht == "temperature":
        heat["T"] = float(hv[0])
    elif ht == "flux":
        heat["q"] = float(hv[0])
    elif ht == "convection":
        heat.update(h=float(hv[0]), Tinf=float(hv[1]))
    return flow, heat


def from_gui(doc):
    """Return (sketch, h, physics, flags) for :func:`fem2d.case.run`."""
    ph = {**DEFAULT_PHYSICS, **(doc.get("physics") or {})}
    ents = []
    for k, d in enumerate(doc.get("entities") or []):
        eid = int(d.get("id", k))
        kind = d.get("kind") or d.get("type")
        if kind == "line":
            e = dict(type="line", p1=list(map(float, d["p0"])), p2=list(map(float, d["p1"])))
        elif kind == "arc":
            a0, sw = float(d["a0"]), float(d["sweep"])
            if abs(sw) >= 2 * math.pi - 1e-12:
                e = dict(type="circle", c=list(map(float, d["c"])), r=float(d["r"]))
            else:                                   # fem2d arcs run CCW from a0 to a1
                lo, hi = (a0, a0 + sw) if sw >= 0 else (a0 + sw, a0)
                e = dict(type="arc", c=list(map(float, d["c"])), r=float(d["r"]), a0=lo, a1=hi)
        else:
            e = dict(type="circle", c=list(map(float, d["c"])), r=float(d["r"]))
        e["id"] = eid
        e["flow"], e["heat"] = _bc(d.get("bc"))
        if d.get("h"):
            e["h"] = float(d["h"])
        ents.append(e)
    heat_on = bool(ph.get("solveHeat", True))
    physics = dict(nu=float(ph["nu"]), alpha=float(ph["kappa"]),
                   beta=float(ph["beta"]) if heat_on else 0.0,
                   gravity=list(map(float, ph.get("gdir") or [0, -1])), Q=float(ph.get("Q") or 0.0),
                   T0=float(ph.get("Tref") or 0.0), solve_flow=bool(ph.get("solveFlow", True)))
    if not heat_on:                                 # temperature still carried, but passive & hidden
        for e in ents:
            e["heat"] = {"type": "insulated"}
    return {"entities": ents, "mesh": doc.get("mesh") or {}}, float(ph.get("h") or 0.05), physics, dict(flow=physics["solve_flow"], heat=heat_on)
