import contextlib
from datetime import datetime, timedelta, timezone
import io
import json
import math
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from spacecad.dynamics import state_at_time, validate_end_date
from spacecad.orbit import DEFAULT_ORBIT, EARTH_J2, EARTH_MU_KM3_S2 as MU, EARTH_RADIUS_KM as R, circular_orbit, nodal_rate, validate_orbit
from spacecad.sun import DEFAULT_SCENE, solar_scene, solar_scene_at_time


class J2Tests(unittest.TestCase):
    def test_independent_gmat_cartesian_year(self):
        folder = Path(__file__).resolve().parents[1]/'spacecad/validation/j2-2026'
        config = json.loads((folder/'protocol.json').read_text())['orbit']
        count = 0
        for line in (folder/'gmat-states.txt').read_text().splitlines():
            try:
                values = [float(v) for v in line.split()]
            except ValueError:
                continue
            if len(values) != 7:
                continue
            t, *expected = values
            state = state_at_time(config, t)
            error = math.dist(state['position_km'], expected[:3])
            self.assertLess(error, 1.0, f'GMAT sampled position at {t} s: {error} km')
            count += 1
        self.assertEqual(count, 15)

    def test_published_sun_synchronous_rate(self):
        # FreeFlyer worked example: a=7000 km, i=97.87377 deg. Its reference
        # R=6378.1363 and mu=398600.442 differ slightly from our WGS84 values.
        c = {**DEFAULT_ORBIT, "altitude_km": 7000-R, "inclination_deg": 97.87377, "j2": True}
        self.assertAlmostEqual(math.degrees(nodal_rate(c))*86400, .98562625, delta=2e-6)

    def test_sign_symmetry_polar_equatorial_and_disabled(self):
        pro = {**DEFAULT_ORBIT, "j2": True}
        self.assertLess(nodal_rate(pro), 0)
        self.assertAlmostEqual(nodal_rate(pro), -nodal_rate({**pro, "inclination_deg": 180-pro["inclination_deg"]}), places=18)
        for inc in (0, 90, 180):
            self.assertEqual(nodal_rate({**pro, "inclination_deg": inc}), 0)
        self.assertEqual(nodal_rate(DEFAULT_ORBIT), 0)
        self.assertEqual(state_at_time(DEFAULT_ORBIT, 86400)["position_km"], state_at_time({**DEFAULT_ORBIT, "j2": False}, 86400)["position_km"])

    def test_variable_radius_osculating_plane_and_velocity_derivative(self):
        c = {**DEFAULT_ORBIT, "j2": True, "raan_deg": 351, "argument_of_latitude_deg": 29}
        for t in (0, 12345, 86400):
            state = state_at_time(c, t)
            self.assertGreater(math.hypot(*state["position_km"]), R)
            if t > 0:
                self.assertGreater(abs(math.hypot(*state["position_km"])-(R+500)), .01)
            inc, raan = math.radians(state["inclination_deg"]), math.radians(state["raan_deg"])
            normal = [math.sin(raan)*math.sin(inc), -math.cos(raan)*math.sin(inc), math.cos(inc)]
            self.assertAlmostEqual(sum(a*b for a,b in zip(normal,state["position_km"])), 0, places=8)
        t, dt = 12345, .01
        a,b,m = state_at_time(c,t-dt),state_at_time(c,t+dt),state_at_time(c,t)
        for k in range(3):
            self.assertAlmostEqual((b["position_km"][k]-a["position_km"][k])/(2*dt),m["velocity_km_s"][k],delta=1e-7)
        initial=circular_orbit(c)
        self.assertEqual(state_at_time(c,0)["velocity_km_s"],initial["initial_velocity_km_s"])

    def test_independent_j2_force_integration_node_trend(self):
        # Predeclared 2% tolerance for a secular mean-plane approximation vs
        # Cartesian J2 with osculating initial elements and short-period terms.
        c = {**DEFAULT_ORBIT, "j2": True}
        initial=circular_orbit(DEFAULT_ORBIT)
        y=initial["initial_position_km"]+initial["initial_velocity_km_s"]
        def derivative(v):
            x,y,z=v[:3];radius=math.hypot(x,y,z);q=5*(z/radius)**2
            k=1.5*EARTH_J2*MU*R**2/radius**5
            return v[3:]+[-MU*x/radius**3+k*x*(q-1),-MU*y/radius**3+k*y*(q-1),-MU*z/radius**3+k*z*(q-3)]
        dt=30;previous=0;unwrapped=0;points=[]
        for step in range(5*86400//dt):
            a=derivative(y);b=derivative([v+dt*k/2 for v,k in zip(y,a)]);cc=derivative([v+dt*k/2 for v,k in zip(y,b)]);d=derivative([v+dt*k for v,k in zip(y,cc)])
            y=[v+dt*(ka+2*kb+2*kc+kd)/6 for v,ka,kb,kc,kd in zip(y,a,b,cc,d)]
            x,p,z,vx,vy,vz=y;hx=p*vz-z*vy;hy=z*vx-x*vz
            angle=math.atan2(hx,-hy);unwrapped+=(angle-previous+math.pi)%(2*math.pi)-math.pi;previous=angle
            if step%20==0:points.append(((step+1)*dt,unwrapped))
        tx=sum(t for t,_ in points)/len(points);mx=sum(v for _,v in points)/len(points)
        measured=sum((t-tx)*(v-mx) for t,v in points)/sum((t-tx)**2 for t,_ in points)
        self.assertLess(abs(measured/nodal_rate(c)-1),.02)

    def test_j2_scene_uses_precessed_plane(self):
        c={**DEFAULT_ORBIT,"j2":True};state=state_at_time(c,10*86400)
        actual=solar_scene_at_time(c,DEFAULT_SCENE,10*86400)
        ref=solar_scene(c,DEFAULT_SCENE,position_km=state["position_km"])
        self.assertEqual(actual["part_position_km"],ref["part_position_km"])
        self.assertEqual(actual["earth_blocks_sun_center"],ref["earth_blocks_sun_center"])

    def test_end_date_leap_short_long_and_rejection(self):
        c={**DEFAULT_ORBIT,"epoch_utc":"2028-02-28T12:00:00Z"}
        self.assertEqual(validate_end_date(c,"2028-02-29T12:00:00Z")["duration_s"],86400)
        self.assertEqual(validate_end_date(c,"2028-02-28T12:00:01Z")["duration_s"],1)
        self.assertEqual(validate_end_date(c,"2029-02-28T12:00:00Z")["duration_s"],366*86400)
        for end in (c["epoch_utc"],"2027-01-01T00:00:00Z","2029-03-01T12:00:00Z","2027-02-29T00:00:00Z",None):
            with self.assertRaises(ValueError):validate_end_date(c,end)

    def test_j2_flags_are_strict(self):
        for bad in (0,1,None,"true",[],{}):
            with self.assertRaises(ValueError):validate_orbit({**DEFAULT_ORBIT,"j2":bad})
        with self.assertRaises(ValueError):validate_orbit({**DEFAULT_ORBIT,"j3":True})

    def test_cli_end_date_consistency(self):
        from spacecad.__main__ import main
        from spacecad.demo import make_demo
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);model=root/'input.json';setup=root/'setup.json'
            model.write_text(json.dumps(make_demo()),encoding='utf-8')
            c={**DEFAULT_ORBIT,"j2":True}
            packet={**circular_orbit(c),"scene":DEFAULT_SCENE,"timeline_span":"end-date","end_date_utc":"2026-11-16T00:01:00Z","playback":{"elapsed_s":20,"duration_s":60,"rate":60}}
            for index,(duration,code) in enumerate(((60,0),(61,2))):
                packet['playback']['duration_s']=duration;setup.write_text(json.dumps(packet),encoding='utf-8')
                args=['spacecad','analyze',str(model),'--scene',str(setup),'--samples','1','--output',str(root/str(index))]
                with patch('sys.argv',args),contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):self.assertEqual(main(),code)
