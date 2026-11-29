"""Example sketches (geometry + boundary conditions + physics) offered in the GUI."""
import copy
import math


def _poly(points, start=0, flows=None, heats=None):
    ents = []
    n = len(points)
    for i in range(n):
        e = dict(id=start + i, type="line", p1=list(points[i]), p2=list(points[(i + 1) % n]))
        if flows and flows[i]:
            e["flow"] = flows[i]
        if heats and heats[i]:
            e["heat"] = heats[i]
        ents.append(e)
    return ents


W = {"type": "wall"}
INS = {"type": "insulated"}


def T(v):
    return {"type": "temperature", "T": v}


PRESETS = {
    "heated_cavity": dict(
        name="Heated cavity (Ra = 1e4, Pr = 0.71)",
        description="de Vahl Davis benchmark: Nu = 2.243 on the hot wall. Non-dimensional "
                    "(velocity scale alpha/L): nu = Pr, alpha = 1, g*beta = Ra*Pr.",
        sketch={"entities": _poly([(0, 0), (1, 0), (1, 1), (0, 1)], flows=[W] * 4,
                                  heats=[INS, T(0.0), INS, T(1.0)])},
        h=0.025, physics=dict(nu=0.71, alpha=1.0, beta=7100.0, gravity=[0, -1], T0=0.5),
        analysis=dict(type="steady")),
    "lid_cavity": dict(
        name="Lid-driven cavity with hot lid (Re = 100)",
        description="Ghia et al. benchmark geometry; lid u = 1, Pr = 0.71.",
        sketch={"entities": _poly([(0, 0), (1, 0), (1, 1), (0, 1)],
                                  flows=[W, W, {"type": "moving", "speed": 1.0, "reverse": True}, W],
                                  heats=[T(0.0), INS, T(1.0), INS])},
        h=0.025, physics=dict(nu=0.01, alpha=0.01 / 0.71, beta=0.0, T0=0.5),
        analysis=dict(type="steady")),
    "cylinder": dict(
        name="Channel with heated cylinder (Re = 20)",
        description="DFG 2D-1 benchmark (Schafer & Turek 1996): drag coefficient C_D = 5.5795, "
                    "lift C_L = 0.0106 with C = 2F/(U_mean^2 D), U_mean = 0.2, D = 0.1.",
        sketch={"entities": _poly([(0, 0), (2.2, 0), (2.2, 0.41), (0, 0.41)],
                                  flows=[W, {"type": "outlet"}, W,
                                         {"type": "inlet", "speed": 0.3, "profile": "parabolic"}],
                                  heats=[INS, INS, INS, T(0.0)])
                + [dict(id=4, type="circle", c=[0.2, 0.2], r=0.05, flow=W, heat=T(1.0), h=0.003)]},
        h=0.02, physics=dict(nu=0.001, alpha=0.001 / 0.71, beta=0.0, T0=0.0),
        analysis=dict(type="steady")),
    "shedding": dict(
        name="Vortex shedding behind a cylinder (Re = 100, transient)",
        description="DFG 2D-2 set-up, U_mean = 1. Periodic shedding develops after t ~ 3.",
        sketch={"entities": _poly([(0, 0), (2.2, 0), (2.2, 0.41), (0, 0.41)],
                                  flows=[W, {"type": "outlet"}, W,
                                         {"type": "inlet", "speed": 1.5, "profile": "parabolic"}],
                                  heats=[INS, INS, INS, T(0.0)])
                + [dict(id=4, type="circle", c=[0.2, 0.2], r=0.05, flow=W, heat=T(1.0), h=0.006)]},
        h=0.025, physics=dict(nu=0.001, alpha=0.001 / 0.71, beta=0.0, T0=0.0),
        analysis=dict(type="transient", dt=0.02, t_end=6.0, save_every=5)),
    "step": dict(
        name="Backward-facing step (Re = 100)",
        description="Inlet above a step of height 0.5; recirculation behind the step.",
        sketch={"entities": _poly([(0, 0.5), (1, 0.5), (1, 0), (8, 0), (8, 1), (0, 1)],
                                  flows=[W, W, W, {"type": "outlet"}, W,
                                         {"type": "inlet", "speed": 1.5, "profile": "parabolic"}],
                                  heats=[INS, INS, T(1.0), INS, INS, T(0.0)])},
        h=0.06, physics=dict(nu=0.01, alpha=0.01 / 0.71, beta=0.0, T0=0.0),
        analysis=dict(type="steady")),
    "conduction": dict(
        name="Conduction: plate with a notch",
        description="Solid conduction (flow off): heat flux in on the left, convective cooling "
                    "on the right, a semicircular notch on top.",
        sketch={"entities": _poly([(0, 0), (1, 0), (1, 0.5)], heats=[INS, {"type": "convection", "h": 5.0, "Tinf": 0.0}, None])[:2]
                + [dict(id=2, type="line", p1=[1, 0.5], p2=[0.7, 0.5]),
                   dict(id=3, type="arc", c=[0.5, 0.5], r=0.2, a0=math.pi, a1=2 * math.pi),
                   dict(id=4, type="line", p1=[0.3, 0.5], p2=[0, 0.5]),
                   dict(id=5, type="line", p1=[0, 0.5], p2=[0, 0], heat={"type": "flux", "q": 2.0})]},
        h=0.03, physics=dict(solve_flow=False, alpha=1.0, T0=0.0),
        analysis=dict(type="steady")),
}


def get(name):
    return copy.deepcopy(PRESETS[name])
