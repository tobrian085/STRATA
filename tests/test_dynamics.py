from datetime import datetime, timezone
import math
import random
import unittest

from spacecad.dynamics import MAX_ELAPSED_S, state_at_time, validate_playback
from spacecad.orbit import DEFAULT_ORBIT, EARTH_MU_KM3_S2, circular_orbit
from spacecad.sun import DEFAULT_SCENE, solar_scene_at_time


def norm(v):
    return math.sqrt(sum(x*x for x in v))


class DynamicsTests(unittest.TestCase):
    def test_zero_time_matches_initial_state(self):
        initial = circular_orbit(DEFAULT_ORBIT)
        state = state_at_time(DEFAULT_ORBIT, 0)
        self.assertEqual(state["position_km"], initial["initial_position_km"])
        self.assertEqual(state["velocity_km_s"], initial["initial_velocity_km_s"])
        self.assertEqual(state["time_utc"], "2026-11-16T00:00:00.000Z")

    def test_quarter_half_and_full_orbit(self):
        config = {**DEFAULT_ORBIT, "inclination_deg": 0}
        orbit = circular_orbit(config)
        for fraction, expected in ((.25, [0, 1, 0]), (.5, [-1, 0, 0]), (1, [1, 0, 0])):
            with self.subTest(fraction=fraction):
                state = state_at_time(config, orbit["period_s"]*fraction)
                for actual, target in zip(state["position_km"], expected):
                    self.assertAlmostEqual(actual/orbit["radius_km"], target, places=12)

    def test_periodicity_after_thousands_of_revolutions(self):
        orbit = circular_orbit(DEFAULT_ORBIT)
        expected = state_at_time(DEFAULT_ORBIT, orbit["period_s"]*.37)
        for laps in (1, 10, 1000, 5000):
            with self.subTest(laps=laps):
                state = state_at_time(DEFAULT_ORBIT, orbit["period_s"]*(laps+.37))
                self.assertLess(norm([a-b for a, b in zip(state["position_km"], expected["position_km"])]), 1e-6)

    def test_seeded_random_energy_plane_and_angular_momentum(self):
        rng = random.Random(6927)
        for index in range(600):
            cfg = {**DEFAULT_ORBIT, "altitude_km": rng.uniform(80, 1000000),
                   "inclination_deg": rng.uniform(0, 180), "raan_deg": rng.uniform(0, 360),
                   "argument_of_latitude_deg": rng.uniform(0, 360)}
            state = state_at_time(cfg, rng.uniform(0, MAX_ELAPSED_S))
            r, v = state["position_km"], state["velocity_km_s"]
            reference = circular_orbit(cfg)
            with self.subTest(index=index):
                self.assertLess(abs(norm(r)/reference["radius_km"]-1), 1e-13)
                self.assertLess(abs(norm(v)/reference["circular_speed_km_s"]-1), 1e-13)
                self.assertLess(abs(sum(a*b for a, b in zip(r, v)))/(norm(r)*norm(v)), 1e-13)
                energy = norm(v)**2/2-EARTH_MU_KM3_S2/norm(r)
                self.assertLess(abs(energy/(-EARTH_MU_KM3_S2/(2*norm(r)))-1), 1e-12)
                hz = r[0]*v[1]-r[1]*v[0]
                self.assertAlmostEqual(hz/(norm(r)*norm(v)), math.cos(math.radians(cfg["inclination_deg"])), places=12)

    def test_against_independent_cartesian_rk4(self):
        # Independent numerical solution of r''=-mu*r/|r|^3, not element rotation.
        config = {**DEFAULT_ORBIT, "raan_deg": 73, "inclination_deg": 121, "argument_of_latitude_deg": 37}
        initial = circular_orbit(config)
        value = initial["initial_position_km"] + initial["initial_velocity_km_s"]
        target = initial["period_s"]*.73
        dt = target/1200
        def derivative(y):
            radius = norm(y[:3])
            return y[3:] + [-EARTH_MU_KM3_S2*x/radius**3 for x in y[:3]]
        for _ in range(1200):
            a = derivative(value)
            b = derivative([x+dt*k/2 for x, k in zip(value, a)])
            c = derivative([x+dt*k/2 for x, k in zip(value, b)])
            d = derivative([x+dt*k for x, k in zip(value, c)])
            value = [x+dt*(ka+2*kb+2*kc+kd)/6 for x, ka, kb, kc, kd in zip(value, a, b, c, d)]
        expected = state_at_time(config, target)
        self.assertLess(norm([a-b for a, b in zip(value[:3], expected["position_km"])]), 2e-5)
        self.assertLess(norm([a-b for a, b in zip(value[3:], expected["velocity_km_s"])]), 2e-8)

    def test_velocity_and_acceleration_finite_differences(self):
        dt, t = .01, 1234.567
        before, middle, after = [state_at_time(DEFAULT_ORBIT, t+d) for d in (-dt, 0, dt)]
        for k in range(3):
            velocity = (after["position_km"][k]-before["position_km"][k])/(2*dt)
            accel = (after["velocity_km_s"][k]-before["velocity_km_s"][k])/(2*dt)
            self.assertAlmostEqual(velocity, middle["velocity_km_s"][k], places=7)
            expected = -EARTH_MU_KM3_S2*middle["position_km"][k]/norm(middle["position_km"])**3
            self.assertAlmostEqual(accel, expected, places=10)

    def test_leap_year_month_and_year_rollover(self):
        cases = [
            ("2028-02-28T12:00:00Z", 86400, "2028-02-29T12:00:00.000Z"),
            ("2028-02-28T12:00:00Z", 172800, "2028-03-01T12:00:00.000Z"),
            ("2026-12-31T23:59:59Z", 1.25, "2027-01-01T00:00:00.250Z"),
            ("2026-11-16T00:00:00Z", .9999996, "2026-11-16T00:00:00.999Z"),
        ]
        for epoch, time, expected in cases:
            with self.subTest(epoch=epoch, time=time):
                self.assertEqual(state_at_time({**DEFAULT_ORBIT, "epoch_utc": epoch}, time)["time_utc"], expected)

    def test_calendar_overflow_is_explicit(self):
        config = {**DEFAULT_ORBIT, "epoch_utc": "9999-12-31T23:59:59Z"}
        with self.assertRaisesRegex(ValueError, "calendar"):
            state_at_time(config, 2)
        with self.assertRaises(ValueError):
            validate_playback({"elapsed_s": 0, "duration_s": 2, "rate": 1}, config)

    def test_invalid_times_and_playback_settings(self):
        for value in (-1, MAX_ELAPSED_S+1, float("inf"), float("nan"), True, "1", None):
            with self.subTest(time=value), self.assertRaises(ValueError):
                state_at_time(DEFAULT_ORBIT, value)
        for value in ({"elapsed_s": 1, "duration_s": .5, "rate": 1},
                      {"elapsed_s": 0, "duration_s": 0, "rate": 1},
                      {"elapsed_s": 0, "duration_s": 1, "rate": 0},
                      {"elapsed_s": 0, "duration_s": 1, "rate": 10001},
                      {"elapsed_s": 0, "duration_s": 1, "rate": True},
                      {"elapsed_s": 0, "duration_s": 1, "rate": 1, "running": True}):
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_playback(value, DEFAULT_ORBIT)

    def test_order_independence_and_boundary_continuity(self):
        period = circular_orbit(DEFAULT_ORBIT)["period_s"]
        times = [0, period-1e-6, period, period+1e-6, MAX_ELAPSED_S]
        forward = {t: state_at_time(DEFAULT_ORBIT, t) for t in times}
        for t in reversed(times):
            self.assertEqual(forward[t], state_at_time(DEFAULT_ORBIT, t))
        self.assertLess(norm([a-b for a, b in zip(forward[period-1e-6]["position_km"], forward[period+1e-6]["position_km"])]), .00002)

    def test_scene_mask_changes_but_manual_sun_stays_fixed(self):
        scene = {**DEFAULT_SCENE, "sun": {"right_ascension_deg": 0, "declination_deg": 0, "distance_au": 1}}
        period = circular_orbit(DEFAULT_ORBIT)["period_s"]
        first = solar_scene_at_time(DEFAULT_ORBIT, scene, 0)
        opposite = solar_scene_at_time(DEFAULT_ORBIT, scene, period/2)
        self.assertFalse(first["earth_blocks_sun_center"])
        self.assertTrue(opposite["earth_blocks_sun_center"])
        self.assertEqual(first["sun_position_km"], opposite["sun_position_km"])


if __name__ == "__main__":
    unittest.main()
