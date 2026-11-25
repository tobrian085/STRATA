"""Cartesian J2 propagation with deterministic eighth-order epoch checkpoints.

The pole uses IAU 1976 precession and the 106-term IAU 1980 nutation,
matching the documented approximate pole in ui/j2_math.js. No drag, tesseral
gravity, tides, third bodies or relativistic acceleration are included.
"""
import math
import json
from pathlib import Path
from datetime import datetime
from array import array
from functools import lru_cache

MU, R, J2 = 398600.4418, 6378.137, 1.08262668e-3
AS = math.pi / (180 * 3600)
TERMS = json.loads((Path(__file__).with_name("iau1980.json")).read_text(encoding="utf-8"))["terms"]


def earth_pole(seconds):
    t = (seconds / 86400 + 2440587.5 - 2451545) / 36525
    rad = math.pi / 180
    zeta = (2306.2181*t + .30188*t*t + .017998*t*t*t)*AS
    z = (2306.2181*t + 1.09468*t*t + .018203*t*t*t)*AS
    theta = (2004.3109*t - .42665*t*t - .041833*t*t*t)*AS
    args = [134.96298139*rad+(1717915922.633*t+31.310*t*t+.064*t*t*t)*AS,
            357.52772333*rad+(129596581.224*t-.577*t*t-.012*t*t*t)*AS,
            93.27191028*rad+(1739527263.137*t-13.257*t*t+.011*t*t*t)*AS,
            297.85036306*rad+(1602961601.328*t-6.891*t*t+.019*t*t*t)*AS,
            125.04452222*rad+(-6962890.539*t+7.455*t*t+.008*t*t*t)*AS]
    dp = de = 0.0
    for row in reversed(TERMS):
        phase = sum(v*args[k] for k, v in enumerate(row[:5]))
        dp += (row[5]+row[6]*t)*math.sin(phase)
        de += (row[7]+row[8]*t)*math.cos(phase)
    dp *= .0001*AS
    de *= .0001*AS
    eps = (84381.448-46.815*t-.00059*t*t+.001813*t*t*t)*AS
    e = eps+de
    v = [math.sin(e)*math.sin(dp), math.sin(e)*math.cos(dp)*math.cos(eps)-math.sin(eps)*math.cos(e),
         math.sin(e)*math.sin(eps)*math.cos(dp)+math.cos(e)*math.cos(eps)]
    a, b, c, d, ct, st = math.cos(zeta), math.sin(zeta), math.cos(z), math.sin(z), math.cos(theta), math.sin(theta)
    return [(a*ct*c-b*d)*v[0]+(a*ct*d+b*c)*v[1]+a*st*v[2],
            (-b*ct*c-a*d)*v[0]+(-b*ct*d+a*c)*v[1]-b*st*v[2],
            -st*c*v[0]-st*d*v[1]+ct*v[2]]


def acceleration(y, pole=(0, 0, 1)):
    x, v, z = y[:3]
    r2 = x*x+v*v+z*z
    r = math.sqrt(r2)
    s = x*pole[0]+v*pole[1]+z*pole[2]
    q, k, f = 5*s*s/r2, 1.5*J2*MU*R*R/(r2*r2*r), -MU/(r2*r)
    return [f*x+k*((q-1)*x-2*s*pole[0]), f*v+k*((q-1)*v-2*s*pole[1]), f*z+k*((q-1)*z-2*s*pole[2])]


def extrapolation_step(y, t, h, derivative):
    table = []
    for k in range(4):
        n = 2*(k+1)
        dt, prev = h/n, y[:]
        d = derivative(y, t)
        cur = [v+dt*d[i] for i, v in enumerate(y)]
        for j in range(1, n):
            d = derivative(cur, t+j*dt)
            nxt = [v+2*dt*d[i] for i, v in enumerate(prev)]
            prev, cur = cur, nxt
        d = derivative(cur, t+h)
        row = [(v+prev[i]+dt*d[i])/2 for i, v in enumerate(cur)]
        for j in range(k):
            factor = (n/(2*(k-j)))**2-1
            old, table[j] = table[j], row
            row = [v+(v-old[i])/factor for i, v in enumerate(row)]
        table.append(row)
    return table[3]


class Propagator:
    def __init__(self, initial, epoch, period, step_s=None, pole=earth_pole):
        self.epoch = datetime.fromisoformat(epoch.replace('Z', '+00:00')).timestamp()
        self.step_s = min(600, period/80) if step_s is None else step_s
        self.states = array('d', initial)
        self.pole, self.pole_hour = pole, None

    def derivative(self, y, t):
        hour = math.floor(t/3600)
        if hour != self.pole_hour:
            self.pole_hour = hour
            self.p0, self.p1 = self.pole(self.epoch+hour*3600), self.pole(self.epoch+(hour+1)*3600)
        f = (t-hour*3600)/3600
        p = [v+(self.p1[i]-v)*f for i, v in enumerate(self.p0)]
        return y[3:]+acceleration(y, p)

    def at(self, t):
        if not math.isfinite(t) or not 0 <= t <= 366*86400:
            raise ValueError('J2 propagation time must be within 0–366 days.')
        h = self.step_s
        while len(self.states)//6 <= math.ceil(t/h):
            i = len(self.states)//6-1
            state = extrapolation_step(list(self.states[-6:]), i*h, h, self.derivative)
            if not all(math.isfinite(v) for v in state) or math.hypot(*state[:3]) <= R:
                raise ValueError('The J2 trajectory reaches the Earth reference sphere. Increase the starting altitude.')
            self.states.extend(state)
        i = math.floor(t/h)
        u = (t-i*h)/h
        a = list(self.states[6*i:6*i+6])
        if u == 0:
            return a
        b = list(self.states[6*i+6:6*i+12])
        a0, a1 = self.derivative(a, i*h), self.derivative(b, (i+1)*h)
        y = [0.0]*6
        for k in range(3):
            c0, c1, c2 = a[k], h*a[k+3], h*h*a0[k+3]/2
            delta, e, f = b[k]-c0-c1-c2, h*b[k+3]-c1-2*c2, h*h*a1[k+3]-2*c2
            c3, c4, c5 = 10*delta-4*e+f/2, -15*delta+7*e-f, 6*delta-3*e+f/2
            y[k] = c0+u*(c1+u*(c2+u*(c3+u*(c4+u*c5))))
            y[k+3] = (c1+u*(2*c2+u*(3*c3+u*(4*c4+u*5*c5))))/h
        return y


@lru_cache(maxsize=2)
def propagator(initial, epoch, period):
    return Propagator(initial, epoch, period)
