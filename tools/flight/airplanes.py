"""Builds the JSBSim files for the SR22T and the SR20.

Lengths are inches in the handbook's own frame: X aft from a datum 100 in ahead of the firewall, Y right, Z up from the
wing root. Weights, limits, speeds and performance targets are from the flight manuals (docs/FLIGHT_MODEL.md lists them).
What the manuals do not give (inertia, stability derivatives) is estimated from the geometry and typical values for this
class of airplane, then adjusted until the airplane meets the manual's performance and handles as described there.
"""
import math, os, sys
import propeller

KT = 1.687810

WING = dict(S=144.9, b=38.3, c=4.0, lemac=132.9)
GROUND_Z = -34.0           # bottom of the tires with the gear unloaded
PROP_Z = 13.5

TYPES = {
    'sr22t': dict(
        title='Cirrus SR22T', gross=3600, empty=2354, empty_x=136.3, fuel_lb=552, tank_x=154.9,
        people=[('Front seats', 380, 143.5, 0, 14), ('Rear seats', 214, 180.0, 0, 14), ('Baggage', 100, 208.0, 0, 18)],
        ixx=1250, iyy=2050, izz=3050,
        cd0=0.0262, k=0.0405, ct=0.955, slip_cd=0.052, flap_cd=(0.0105, 0.0310),
        stall=((1.470, 14.6), (1.725, 13.4), (2.065, 12.8)),
        prop=dict(d=78, ixx=3.2, c75=0.155, twist=0.95, lo=13.0, hi=42.0, maxrpm=2500, gov=(900, 2500)),
        engine=dict(name='tsio550k', disp=552, bore=5.25, stroke=4.25, cyl=6, cr=7.5, hp=315, rpm=2500, idle=480, mapmax=36.5, boost=dict(psi=3.23, alt=25000), isfc=0.385, fric=14, ve=0.86),
    ),
    'sr20': dict(
        title='Cirrus SR20', gross=3150, empty=2122, empty_x=135.4, fuel_lb=336, tank_x=154.9,
        people=[('Front seats', 380, 143.5, 0, 14), ('Rear seats', 212, 180.0, 0, 14), ('Baggage', 100, 208.0, 0, 18)],
        ixx=1180, iyy=1850, izz=2800,
        cd0=0.0240, k=0.0405, roll=0.042, tip=True, ct=0.950, slip_cd=0.055, flap_cd=(0.0085, 0.0225),
        stall=((1.425, 14.6), (1.640, 13.4), (1.850, 12.8)),
        prop=dict(d=74, ixx=2.7, c75=0.138, twist=0.80, lo=11.5, hi=38.0, maxrpm=2700, gov=(900, 2700)),
        engine=dict(name='io390c', disp=389, bore=5.319, stroke=4.375, cyl=4, cr=8.9, hp=215, rpm=2700, idle=480, mapmax=29.6, boost=None, isfc=0.340, fric=9, ve=0.88),
    ),
}

FLAPS = (0, 16, 32)     # degrees at UP, 50%, 100%

# Lift of the whole airplane with the elevator neutral, against angle of attack (deg) and flap setting. The curves are
# straight up to about 10 degrees, round over, and drop after the stall. The drooped outer wing keeps the drop gentle.
CLA = 5.35 / 57.2958
CL0 = (0.300, 0.590, 0.875)      # each airplane's 'stall' row gives its highest lift coefficient and the angle where it is reached


def lift(a, f, stall):
    c0, (cm, am) = CL0[f], stall[f]
    lin = c0 + CLA * a
    a1 = am - 6.0                                   # where the curve starts to bend
    y1 = c0 + CLA * a1
    if a <= a1:
        lo = -0.95 if f == 0 else -0.75
        return max(lin, lo + 0.30 * (lin - lo) if lin < lo else lin) if a > -20 else -0.70 - 0.2 * math.sin(math.radians(2 * abs(a) - 40)) * (1 if a > -90 else -1)
    if a <= am:                                     # cubic with matched slopes: CLA at a1, 0 at am
        t = (a - a1) / (am - a1); h = am - a1
        return (2 * t**3 - 3 * t**2 + 1) * y1 + (t**3 - 2 * t**2 + t) * h * CLA + (-2 * t**3 + 3 * t**2) * cm
    post = 1.04 + 0.07 * f                     # settled lift after the stall
    drop = cm - (cm - post) * (1 - math.exp(-((a - am) / 5.5) ** 1.35))
    plate = 1.05 * math.sin(math.radians(2 * a))
    w = min(max((a - 28) / 20.0, 0), 1)
    return drop * (1 - w) + plate * w


ALPHAS = [-90, -60, -40, -25, -20, -16, -12, -8, -4, 0, 4, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 25, 30, 38, 50, 70, 90]


def drag_stall(a):
    """Extra drag of separated flow, on top of the parabolic polar."""
    a = abs(a)
    if a < 11: return 0.0
    d = 0.011 * (a - 11) ** 1.35
    return min(d, 1.45 * math.sin(math.radians(a)) ** 2 + 0.03) if a > 16 else d


def table1(name, var, rows, fmt='%.4f'):
    return '<table>%s<independentVar lookup="row">%s</independentVar><tableData>\n%s\n</tableData></table>' % ('', var, '\n'.join('  %g %s' % (r[0], fmt % r[1]) for r in rows))


def table2(var_r, var_c, rows, cols, f, fmt='%.4f'):
    head = '      ' + ' '.join('%8g' % c for c in cols)
    body = '\n'.join('  %6g ' % r + ' '.join(fmt % f(i, j) for j in range(len(cols))) for i, r in enumerate(rows))
    return '<table><independentVar lookup="row">%s</independentVar><independentVar lookup="column">%s</independentVar><tableData>\n%s\n%s\n</tableData></table>' % (var_r, var_c, head, body)


def fn(name, *terms):
    return '    <function name="aero/%s"><product>%s</product></function>\n' % (name, ''.join(t if t.startswith('<') else ('<value>%s</value>' % t if t.replace('.', '').replace('-', '').replace('e', '').isdigit() else '<property>%s</property>' % t) for t in terms))


QS, QSB, QSC = ('aero/qbar-psf', 'metrics/Sw-sqft'), ('aero/qbar-psf', 'metrics/Sw-sqft', 'metrics/bw-ft'), ('aero/qbar-psf', 'metrics/Sw-sqft', 'metrics/cbarw-ft')
P2V, C2V = 'aero/bi2vel', 'aero/ci2vel'


def aero(t):
    A, F = 'aero/alpha-deg', 'fcs/flap-pos-deg'
    s = '  <aerodynamics>\n'
    # helpers: ground effect on induced drag and lift, thrust loading (how strong the propeller wash is), stall softening
    s += '    <function name="aero/ge-drag">%s</function>\n' % table1('', 'aero/h_b-mac-ft', [(0, .42), (.1, .50), (.15, .60), (.2, .69), (.3, .80), (.4, .87), (.5, .91), (.7, .955), (1.0, .985), (1.3, 1)])
    s += '    <function name="aero/ge-lift">%s</function>\n' % table1('', 'aero/h_b-mac-ft', [(0, 1.16), (.1, 1.105), (.15, 1.065), (.2, 1.045), (.3, 1.025), (.5, 1.010), (.8, 1.003), (1.1, 1)])
    s += '    <function name="aero/wash"><min><value>1.6</value><max><value>-0.15</value><quotient><property>propulsion/engine/thrust-lbs</property><sum><value>250</value><product><property>aero/qbar-psf</property><property>metrics/Sw-sqft</property></product></sum></quotient></max></min></function>\n'
    s += '    <function name="aero/attached">%s</function>\n' % table1('', A, [(-20, .35), (-14, 1), (12.5, 1), (14.5, .90), (17, .62), (20, .45), (30, .30), (60, .12)])
    s += '    <function name="aero/cl"><quotient><property>forces/fwz-aero-lbs</property><sum><value>1</value><product><property>aero/qbar-psf</property><property>metrics/Sw-sqft</property></product></sum></quotient></function>\n'
    # ---- lift
    s += '   <axis name="LIFT">\n'
    s += fn('lift/alpha', *QS, 'aero/ge-lift', table2(A, F, ALPHAS, FLAPS, lambda i, j: lift(ALPHAS[i], j, t['stall'])))
    s += fn('lift/pitch-rate', *QS, C2V, 'velocities/q-aero-rad_sec', '6.2')
    s += fn('lift/alphadot', *QS, C2V, 'aero/alphadot-rad_sec', '1.8')
    s += fn('lift/elevator', *QS, 'fcs/elevator-pos-rad', '0.45')
    s += fn('lift/wash', *QS, 'aero/wash', '0.10', table1('', A, [(-10, 0), (0, .5), (10, 1.6), (16, 2.0), (22, 1.6), (40, .5)]))
    s += '   </axis>\n   <axis name="DRAG">\n'
    s += fn('drag/parasite', *QS, '%.4f' % t['cd0'])
    s += fn('drag/induced', *QS, 'aero/cl-squared', '%.4f' % t['k'], 'aero/ge-drag')
    s += fn('drag/stall', *QS, table1('', A, [(a, drag_stall(a)) for a in (-90, -60, -40, -25, -18, -14, -11, 0, 11, 12, 13, 14, 15, 16, 18, 20, 23, 27, 35, 50, 70, 90)]))
    s += fn('drag/flap', *QS, table1('', F, [(0, 0), (16, t['flap_cd'][0]), (32, t['flap_cd'][1])]))
    s += fn('drag/sideslip', *QS, table1('', 'aero/mag-beta-deg', [(0, 0), (5, .004), (10, .018), (15, .042), (25, .12), (45, .40), (90, .95)]))
    s += fn('drag/elevator', *QS, 'fcs/mag-elevator-pos-rad', '0.030')
    s += fn('drag/wash', *QS, 'aero/wash', '%.4f' % t['slip_cd'])      # air driven back over the cowl, wing roots and gear
    s += '   </axis>\n   <axis name="SIDE">\n'
    s += fn('side/beta', *QS, 'aero/beta-rad', '-0.56')
    s += fn('side/rudder', *QS, 'fcs/rudder-pos-rad', '0.155')
    s += fn('side/roll-rate', *QS, P2V, 'velocities/p-aero-rad_sec', '-0.05')
    s += fn('side/yaw-rate', *QS, P2V, 'velocities/r-aero-rad_sec', '0.26')
    s += '   </axis>\n   <axis name="ROLL">\n'
    s += fn('roll/beta', *QSB, 'aero/beta-rad', '-0.094')
    s += fn('roll/roll-rate', *QSB, P2V, 'velocities/p-aero-rad_sec', '-0.51', table1('', A, [(-16, .5), (-10, 1), (11.5, 1), (14.5, .82), (17, .62), (20, .52), (28, .42), (45, .3)]))
    s += fn('roll/yaw-rate', *QSB, P2V, 'velocities/r-aero-rad_sec', 'aero/attached', table1('', 'aero/cl', [(-.5, -.03), (0, .07), (.5, .16), (1, .265), (1.5, .37), (2.1, .48)]))
    s += fn('roll/aileron', *QSB, 'fcs/aileron-pos-rad', '0.235', 'aero/attached')
    s += fn('roll/rudder', *QSB, 'fcs/rudder-pos-rad', '0.011')
    s += '   </axis>\n   <axis name="PITCH">\n'
    s += fn('pitch/zero', *QSC, '%.4f' % t.get('cm0', 0.062))
    s += fn('pitch/alpha', *QSC, table1('', A, [(-90, .55), (-40, .50), (-20, .30), (-12, .185), (0, 0), (8, -.1235), (11, -.170), (13, -.215), (14.5, -.275), (16, -.40), (18, -.58), (20, -.70), (25, -.84), (32, -.92), (45, -1.0), (90, -1.1)]))
    s += fn('pitch/pitch-rate', *QSC, C2V, 'velocities/q-aero-rad_sec', '-21.0')
    s += fn('pitch/alphadot', *QSC, C2V, 'aero/alphadot-rad_sec', '-7.0')
    s += fn('pitch/elevator', *QSC, 'fcs/elevator-pos-rad', '-1.62', '<sum><value>1</value><product><value>0.45</value><property>aero/wash</property></product></sum>', table1('', A, [(-20, .7), (-10, 1), (12, 1), (15, .93), (18, .80), (22, .68), (40, .5)]))
    s += fn('pitch/flap', *QSC, table1('', F, [(0, 0), (16, -.018), (32, -.052)]))
    s += fn('pitch/wash', *QSC, 'aero/wash', '0.020')
    s += fn('pitch/ground', *QSC, 'aero/cl', '-0.045', '<difference><value>1</value><property>aero/ge-drag</property></difference>')   # less downwash at the tail: the nose gets heavier in the flare
    s += '   </axis>\n   <axis name="YAW">\n'
    s += fn('yaw/beta', *QSB, 'aero/beta-rad', '0.082')
    s += fn('yaw/roll-rate', *QSB, P2V, 'velocities/p-aero-rad_sec', 'aero/attached', table1('', 'aero/cl', [(-.5, .02), (0, -.005), (.5, -.045), (1, -.085), (1.5, -.125), (2.1, -.16)]))
    s += fn('yaw/yaw-rate', *QSB, P2V, 'velocities/r-aero-rad_sec', '-0.125', table1('', A, [(0, 1), (12, 1), (17, 1.35), (25, 1.5), (90, 1.5)]))
    s += fn('yaw/rudder', *QSB, 'fcs/rudder-pos-rad', '-0.082', '<sum><value>1</value><product><value>0.45</value><property>aero/wash</property></product></sum>')
    s += fn('yaw/aileron', *QSB, 'fcs/aileron-pos-rad', table1('', 'aero/cl', [(0, -.003), (.5, -.010), (1, -.019), (1.5, -.028), (2.1, -.036)]))
    s += fn('yaw/wash', *QSB, '-0.0145', '<difference><property>aero/wash</property><value>0.035</value></difference>')      # the turning wash strikes the fin; the fin is offset to cancel it in cruise
    s += '   </axis>\n  </aerodynamics>\n'
    return s


def surface(ch, name, cmd, out, lo, hi, trim=None, tau=0.045):
    s = '    <channel name="%s">\n' % name
    s += '      <summer name="fcs/%s-sum"><input>%s</input>%s<clipto><min>-1</min><max>1</max></clipto></summer>\n' % (ch, cmd, '<input>%s</input>' % trim if trim else '')
    s += '      <lag_filter name="fcs/%s-lag"><input>fcs/%s-sum</input><c1>%g</c1></lag_filter>\n' % (ch, ch, 1 / tau)
    s += '      <aerosurface_scale name="fcs/%s-scale"><input>fcs/%s-lag</input><range><min>%g</min><max>%g</max></range><gain>0.0174533</gain><output>%s</output></aerosurface_scale>\n    </channel>\n' % (ch, ch, lo, hi, out)
    return s


def fcs():
    s = '  <flight_control name="Cirrus controls">\n'
    # elevator 25 up, 15 down; pull (negative command) raises it
    s += surface('elevator', 'Pitch', 'fcs/elevator-cmd-norm', 'fcs/elevator-pos-rad', -25, 15, 'fcs/pitch-trim-cmd-norm')
    s += surface('aileron', 'Roll', 'fcs/aileron-cmd-norm', 'fcs/aileron-pos-rad', -12.5, 12.5, 'fcs/roll-trim-cmd-norm')
    s += surface('rudder', 'Yaw', 'fcs/rudder-cmd-norm', 'fcs/rudder-pos-rad', -20, 20, 'fcs/yaw-trim-cmd-norm')
    s += '''    <channel name="Flaps">
      <kinematic name="fcs/flap-control"><input>fcs/flap-cmd-norm</input><traverse>
        <setting><position>0</position><time>0</time></setting>
        <setting><position>16</position><time>3.2</time></setting>
        <setting><position>32</position><time>3.0</time></setting>
      </traverse><output>fcs/flap-pos-deg</output></kinematic>
    </channel>
  </flight_control>
'''
    return s


def gear(t):
    def leg(name, x, y, k, c, steer, brake, extra=''):
        return '''    <contact type="BOGEY" name="%s"><location unit="IN"><x>%g</x><y>%g</y><z>%g</z></location>
      <static_friction>0.80</static_friction><dynamic_friction>0.55</dynamic_friction><rolling_friction>%g</rolling_friction>
      <spring_coeff unit="LBS/FT">%g</spring_coeff><damping_coeff unit="LBS/FT/SEC">%g</damping_coeff><damping_coeff_rebound unit="LBS/FT/SEC">%g</damping_coeff_rebound>
      <max_steer unit="DEG">%g</max_steer>%s<brake_group>%s</brake_group><retractable>0</retractable></contact>
''' % (name, x, y, GROUND_Z, t.get('roll', 0.026), k, c, c * 1.5, steer, extra, brake)
    w = t['gross'] / 3600
    s = '  <ground_reactions>\n'
    s += leg('NOSE', 72, 0, 2300 * w, 260 * w, 60, 'NONE', '<castered>0</castered>')
    s += leg('LEFT', 157, -56, 6400 * w, 560 * w, 0, 'LEFT') + leg('RIGHT', 157, 56, 6400 * w, 560 * w, 0, 'RIGHT')
    for n, x, y, z in (('LEFT_TIP', 150, -229, 17), ('RIGHT_TIP', 150, 229, 17), ('TAIL', 352, 0, 6), ('SPINNER', 50, 0, PROP_Z), ('BELLY', 130, 0, -9), ('PROP', 57, 0, PROP_Z - t['prop']['d'] / 2)):
        s += '    <contact type="STRUCTURE" name="%s"><location unit="IN"><x>%g</x><y>%g</y><z>%g</z></location><static_friction>0.5</static_friction><dynamic_friction>0.4</dynamic_friction><spring_coeff unit="LBS/FT">9000</spring_coeff><damping_coeff unit="LBS/FT/SEC">1600</damping_coeff></contact>\n' % (n, x, y, z)
    return s + '  </ground_reactions>\n'


def airplane(key):
    t = TYPES[key]
    s = '<?xml version="1.0"?>\n<!-- Made by tools/flight/airplanes.py. Edit that file, not this one. -->\n<fdm_config name="%s" version="2.0" release="BETA">\n' % key
    s += '  <fileheader><author>USA Airspace Trainer</author><description>%s, built from its published handbook figures. For play and study, not for flight training credit.</description></fileheader>\n' % t['title']
    s += '''  <metrics>
    <wingarea unit="FT2">%g</wingarea><wingspan unit="FT">%g</wingspan><chord unit="FT">%g</chord>
    <htailarea unit="FT2">35</htailarea><htailarm unit="FT">14.5</htailarm><vtailarea unit="FT2">20</vtailarea><vtailarm unit="FT">15</vtailarm>
    <location name="AERORP" unit="IN"><x>%g</x><y>0</y><z>6</z></location>
    <location name="EYEPOINT" unit="IN"><x>141</x><y>-13</y><z>38</z></location>
    <location name="VRP" unit="IN"><x>144.5</x><y>0</y><z>%g</z></location>
  </metrics>
''' % (WING['S'], WING['b'], WING['c'], WING['lemac'] + 12.0, PROP_Z)
    s += '''  <mass_balance>
    <ixx unit="SLUG*FT2">%g</ixx><iyy unit="SLUG*FT2">%g</iyy><izz unit="SLUG*FT2">%g</izz><ixz unit="SLUG*FT2">-60</ixz>
    <emptywt unit="LBS">%g</emptywt><location name="CG" unit="IN"><x>%g</x><y>0</y><z>8</z></location>
''' % (t['ixx'], t['iyy'], t['izz'], t['empty'], t['empty_x'])
    for n, w, x, y, z in t['people']:
        s += '    <pointmass name="%s"><weight unit="LBS">%g</weight><location unit="IN"><x>%g</x><y>%g</y><z>%g</z></location></pointmass>\n' % (n, w, x, y, z)
    s += '  </mass_balance>\n' + gear(t)
    s += '''  <propulsion>
    <engine file="%s"><feed>0</feed><feed>1</feed>
      <thruster file="%s_prop"><location unit="IN"><x>57</x><y>0</y><z>%g</z></location><orient unit="DEG"><roll>0</roll><pitch>0</pitch><yaw>0</yaw></orient><sense>1</sense><p_factor>9</p_factor></thruster>
    </engine>
''' % (t['engine']['name'], key, PROP_Z)
    for y in (-72, 72):
        s += '    <tank type="FUEL"><location unit="IN"><x>%g</x><y>%g</y><z>5</z></location><capacity unit="LBS">%g</capacity><contents unit="LBS">%g</contents></tank>\n' % (t['tank_x'], y, t['fuel_lb'] / 2 + 8, t['fuel_lb'] / 2)
    s += '  </propulsion>\n' + fcs() + aero(t) + '</fdm_config>\n'
    return s


def engine(key):
    e = TYPES[key]['engine']; b = e['boost']
    s = '<?xml version="1.0"?>\n<piston_engine name="%s">\n' % e['name']
    s += '  <minmp unit="INHG">6.5</minmp><maxmp unit="INHG">%g</maxmp><man-press-lag>0.25</man-press-lag>\n' % (e['mapmax'] if not b else 29.4)
    s += '  <displacement unit="IN3">%g</displacement><bore unit="IN">%g</bore><stroke unit="IN">%g</stroke><cylinders>%d</cylinders><compression-ratio>%g</compression-ratio>\n' % (e['disp'], e['bore'], e['stroke'], e['cyl'], e['cr'])
    s += '  <maxhp>%g</maxhp><cycles>4</cycles><idlerpm>%g</idlerpm><maxrpm>%g</maxrpm><maxthrottle>1.0</maxthrottle><minthrottle>0.0</minthrottle><sparkfaildrop>0.06</sparkfaildrop>\n' % (e['hp'], e['idle'], e['rpm'])
    s += '  <volumetric-efficiency>%g</volumetric-efficiency><bsfc unit="LBS/HP*HR">%g</bsfc><static-friction unit="HP">%g</static-friction><ram-air-factor>0.8</ram-air-factor><starter-torque>150</starter-torque><starter-rpm>820</starter-rpm>\n' % (e['ve'], e['isfc'], e['fric'])
    if b:
        s += '  <numboostspeeds>1</numboostspeeds><boostoverride>0</boostoverride><boostmanual>0</boostmanual><ratedboost1 unit="PSI">%g</ratedboost1><ratedpower1 unit="HP">%g</ratedpower1><ratedrpm1>%g</ratedrpm1><ratedaltitude1 unit="FT">%g</ratedaltitude1>\n' % (b['psi'], e['hp'], e['rpm'], b['alt'])
    return s + '</piston_engine>\n'


def prop(key):
    t = TYPES[key]; p = t['prop']
    ct, cp = propeller.tables(c75=p['c75'], twist=p['twist'])
    def tab(name, T):
        return '  <table name="%s" type="internal"><tableData>\n        %s\n%s\n  </tableData></table>\n' % (name, ' '.join('%8g' % b for b in propeller.BETAS), '\n'.join('  %4.2f  ' % j + ' '.join('%8.4f' % v for v in r) for j, r in zip(propeller.JS, T)))
    s = '<?xml version="1.0"?>\n<propeller version="1.01" name="%s, %g in, three blades, constant speed">\n' % (t['title'], p['d'])
    s += '  <ixx unit="SLUG*FT2">%g</ixx><diameter unit="IN">%g</diameter><numblades>3</numblades><gearratio>1</gearratio><minpitch>%g</minpitch><maxpitch>%g</maxpitch><minrpm>%g</minrpm><maxrpm>%g</maxrpm><constspeed>1</constspeed>\n  <ct_factor>%g</ct_factor><cp_factor>1</cp_factor>\n' % (p['ixx'], p['d'], p['lo'], p['hi'], p['gov'][0], p['gov'][1], t['ct'])
    s += tab('C_THRUST', ct) + tab('C_POWER', cp)
    if t.get('tip'):     # blunt older blades at 2,700 rpm: the tips near the speed of sound waste some thrust
        s += '  <table name="CT_MACH" type="internal"><tableData>\n' + '\n'.join('    %.2f %.3f' % r for r in ((0, 1), (.78, 1), (.80, .992), (.82, .975), (.84, .950), (.86, .915), (.90, .84))) + '\n  </tableData></table>\n'
    return s + '</propeller>\n'


def files():
    out = {}
    for key in TYPES:
        out.update({'aircraft/%s/%s.xml' % (key, key): airplane(key), 'engine/%s.xml' % TYPES[key]['engine']['name']: engine(key), 'engine/%s_prop.xml' % key: prop(key)})
    return out


if __name__ == '__main__':
    """airplanes.py            writes engine/aircraft.json for the page
       airplanes.py FOLDER     writes the XML files as JSBSim's own tools want them"""
    if len(sys.argv) > 1:
        for f, text in files().items():
            p = os.path.join(sys.argv[1], f); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').write(text)
    else:
        import json, re
        p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../engine/aircraft.json')
        json.dump({f: re.sub(r'\n\s+', '\n', t) for f, t in files().items()}, open(p, 'w'), separators=(',', ':'))
        print('engine/aircraft.json', os.path.getsize(p), 'bytes')
