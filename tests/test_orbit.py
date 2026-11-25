import math
import unittest

from spacecad.orbit import DEFAULT_ORBIT, EARTH_MU_KM3_S2, EARTH_RADIUS_KM, circular_orbit, validate_orbit


def norm(v):
    return math.sqrt(sum(x*x for x in v))


def dot(a, b):
    return sum(x*y for x, y in zip(a, b))


class OrbitTests(unittest.TestCase):
    def test_equatorial_initial_axes(self):
        result = circular_orbit({**DEFAULT_ORBIT, "inclination_deg": 0})
        r, v = result["initial_position_km"], result["initial_velocity_km_s"]
        self.assertEqual(r, [EARTH_RADIUS_KM+500, 0, 0])
        self.assertEqual(v[0], 0)
        self.assertEqual(v[2], 0)
        self.assertGreater(v[1], 0)

    def test_polar_quarter_orbit(self):
        result = circular_orbit({**DEFAULT_ORBIT, "inclination_deg": 90, "argument_of_latitude_deg": 90})
        self.assertAlmostEqual(result["initial_position_km"][2], EARTH_RADIUS_KM+500)
        self.assertAlmostEqual(result["initial_position_km"][0], 0)
        self.assertLess(result["initial_velocity_km_s"][0], 0)

    def test_raan_rotates_node(self):
        result = circular_orbit({**DEFAULT_ORBIT, "raan_deg": 90})
        self.assertAlmostEqual(result["initial_position_km"][0], 0)
        self.assertAlmostEqual(result["initial_position_km"][1], EARTH_RADIUS_KM+500)
        self.assertGreater(result["initial_velocity_km_s"][2], 0)

    def test_state_energy_and_plane_invariants(self):
        for inc in (0, 51.6, 90, 120, 180):
            for phase in (0, 33, 180, 270):
                with self.subTest(inc=inc, phase=phase):
                    result = circular_orbit({**DEFAULT_ORBIT, "inclination_deg": inc,
                                             "raan_deg": 27, "argument_of_latitude_deg": phase})
                    r, v = result["initial_position_km"], result["initial_velocity_km_s"]
                    self.assertAlmostEqual(dot(r, v), 0, places=8)
                    self.assertAlmostEqual(norm(r), result["radius_km"], places=8)
                    self.assertAlmostEqual(norm(v)**2/2-EARTH_MU_KM3_S2/norm(r),
                                           -EARTH_MU_KM3_S2/(2*result["radius_km"]), places=10)
                    hz = r[0]*v[1]-r[1]*v[0]
                    self.assertAlmostEqual(hz/(norm(r)*norm(v)), math.cos(math.radians(inc)), places=12)

    def test_kepler_period_and_altitude_trend(self):
        low = circular_orbit(DEFAULT_ORBIT)
        high = circular_orbit({**DEFAULT_ORBIT, "altitude_km": 1000})
        self.assertAlmostEqual(low["period_s"]**2 / low["radius_km"]**3,
                               4*math.pi**2/EARTH_MU_KM3_S2, places=16)
        self.assertGreater(high["period_s"], low["period_s"])
        self.assertLess(high["circular_speed_km_s"], low["circular_speed_km_s"])

    def test_date_labels_state_without_adding_unimplemented_physics(self):
        first = circular_orbit(DEFAULT_ORBIT)
        second = circular_orbit({**DEFAULT_ORBIT, "epoch_utc": "2028-02-29T12:34:56+00:00"})
        self.assertEqual(first["initial_position_km"], second["initial_position_km"])
        self.assertEqual(second["orbit"]["epoch_utc"], "2028-02-29T12:34:56Z")

    def test_invalid_dates_and_values(self):
        for date in ("2027-02-29T00:00:00Z", "2026-11-16", "2026-11-16T00:00:00",
                     "2026-11-16T00:00:00-07:00", "2026-11-16T00:00:00.500Z", None):
            with self.subTest(date=date), self.assertRaises(ValueError):
                validate_orbit({**DEFAULT_ORBIT, "epoch_utc": date})
        for field, values in {
            "altitude_km": [0, -1, float("inf"), float("nan"), True, "500", 1000001],
            "inclination_deg": [-1, 181],
            "raan_deg": [-1, 361],
            "argument_of_latitude_deg": [-1, 361],
        }.items():
            for value in values:
                with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                    validate_orbit({**DEFAULT_ORBIT, field: value})

    def test_angle_wrap_and_missing_inputs(self):
        result = validate_orbit({**DEFAULT_ORBIT, "raan_deg": 360, "argument_of_latitude_deg": 360})
        self.assertEqual(result["raan_deg"], 0)
        self.assertEqual(result["argument_of_latitude_deg"], 0)
        with self.assertRaises(ValueError):
            validate_orbit({"altitude_km": 500})


if __name__ == "__main__":
    unittest.main()
