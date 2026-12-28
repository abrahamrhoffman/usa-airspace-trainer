"""Thrust and power tables for a constant-speed propeller, from blade-element momentum theory.

For each advance ratio J = V/(nD) and blade angle (at 75% radius) the inflow angle is solved at 24 stations along the
blade, with Prandtl's tip loss and an airfoil that stalls. The result covers static thrust, climb, cruise and windmilling.
"""
import math

R0 = 0.16   # hub radius / tip radius


def airfoil(a, x):
    """Lift and drag of the section at angle of attack a (rad). x is the radius fraction: thick and cambered inboard, thin outboard."""
    a0 = -math.radians(5.0 - 2.4 * x)
    clmax, clmin = 1.45 - 0.15 * x, -0.95
    slope = 5.9
    lin = slope * (a - a0)
    plate = 1.15 * math.sin(2 * (a - 0.4 * a0))
    # smooth change from the attached to the stalled curve
    up = 1 / (1 + math.exp(-(lin - clmax) * 7.0)); dn = 1 / (1 + math.exp((lin - clmin) * 7.0))
    s = max(up, dn)
    cl = lin * (1 - s) + (plate if abs(a) < math.pi / 2 else 0) * s
    cd0 = 0.0085 + 0.022 * (1 - x) ** 2 + 0.0075 * (min(max(lin, -1.2), 1.6) - 0.35) ** 2
    cd = cd0 * (1 - s) + (0.03 + 1.75 * math.sin(a) ** 2) * s
    return cl, cd


def blade(x, beta75, twist):
    """Blade angle at a station: constant-pitch twist, eased as on real blades. twist = geometric pitch / diameter it was cut for."""
    b = math.atan(twist / (math.pi * x)) - math.atan(twist / (math.pi * 0.75))
    return beta75 + 0.92 * b


def chord(x, c75):
    """Chord / radius. Widest near mid-blade, rounded at the tip."""
    root = 0.62 + 0.38 * min(1.0, (x - R0) / 0.28)
    tip = 1.0 if x < 0.86 else math.sqrt(max(0.0, 1 - ((x - 0.86) / 0.145) ** 2)) * 0.62 + 0.38
    return c75 * root * tip * (1.06 - 0.12 * max(0.0, x - 0.45) / 0.55)


def coefficients(J, beta_deg, blades=3, c75=0.155, twist=0.95, n=24):
    ct = cp = 0.0
    b75 = math.radians(beta_deg)
    for i in range(n):
        x = R0 + (1 - R0) * (i + 0.5) / n
        dx = (1 - R0) / n
        th = blade(x, b75, twist)
        c = chord(x, c75)
        sig = blades * c / (2 * math.pi * x)
        lam = J / (math.pi * x)       # V / (omega r)

        def solve(phi):
            s, k = math.sin(phi), math.cos(phi)
            cl, cd = airfoil(th - phi, x)
            cn, ct_ = cl * k - cd * s, cl * s + cd * k
            f = blades / 2 * (1 - x) / (x * max(abs(s), 1e-4))
            F = max(2 / math.pi * math.acos(min(1.0, math.exp(-min(f, 40)))), 0.05)
            kap = sig * cn / (4 * F * s * s)
            kat = sig * ct_ / (4 * F * s * k)
            return s * (1 - kap) - lam * k * (1 + kat), cn, ct_, kat
        # the residual changes sign once between nearly zero inflow and straight on
        lo, hi = 1e-4, math.pi / 2 - 1e-4
        rlo = solve(lo)[0]
        # march to bracket the first upward crossing
        m, prev = 60, (lo, rlo)
        br = None
        for j in range(1, m + 1):
            p = lo + (hi - lo) * (j / m) ** 1.6
            r = solve(p)[0]
            if (prev[1] < 0) != (r < 0):
                br = (prev[0], p, prev[1]); break
            prev = (p, r)
        if br is None:
            continue
        a, b, ra = br
        for _ in range(50):
            mid = 0.5 * (a + b); rm = solve(mid)[0]
            if (rm < 0) == (ra < 0): a, ra = mid, rm
            else: b = mid
        phi = 0.5 * (a + b)
        _, cn, ctan, kat = solve(phi)
        w = math.pi * x / ((1 + kat) * math.cos(phi))      # W / (nD)
        q = 0.5 * w * w * blades * c * 0.5 * dx * 0.5       # per rho n^2 D^4: chord c is in radii, dr = dx * D/2
        ct += q * cn
        cp += q * ctan * x * math.pi                        # torque * omega: r = x D/2, omega = 2 pi n
    return ct, cp


JS = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.35, 1.5, 1.7, 2.0, 2.4, 3.0, 5.0]
BETAS = [8, 12, 16, 20, 24, 28, 32, 36, 40, 45, 50, 60]


def tables(**kw):
    T = [[coefficients(max(j, 0.005), b, **kw) for b in BETAS] for j in JS]
    return [[c[0] for c in r] for r in T], [[c[1] for c in r] for r in T]


if __name__ == '__main__':
    ct, cp = tables()
    print('CT'); print('J     ' + ''.join('%8d' % b for b in BETAS))
    for j, r in zip(JS, ct): print('%.2f  ' % j + ''.join('%8.4f' % v for v in r))
    print('CP')
    for j, r in zip(JS, cp): print('%.2f  ' % j + ''.join('%8.4f' % v for v in r))
    print('efficiency')
    for j, r, s in zip(JS, ct, cp): print('%.2f  ' % j + ''.join('%8.3f' % (j * a / b if b > 0 and a > 0 else 0) for a, b in zip(r, s)))
