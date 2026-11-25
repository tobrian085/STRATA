import copy
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import random
import unittest

from spacecad.ephemeris import sun_at_utc
from spacecad.orbit import DEFAULT_ORBIT
from spacecad.sun import DEFAULT_SCENE, solar_scene_at_time, validate_scene, validate_scene_interval


def angular_error(a, b):
    cross = [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
    return math.degrees(math.atan2(math.hypot(*cross), sum(x*y for x, y in zip(a, b)))) * 3600


class EphemerisTests(unittest.TestCase):
    def test_independent_horizons_geocentric_icrf_vectors(self):
        fixture = json.loads((Path(__file__).parent / "fixtures/horizons_sun.json").read_text())
        self.assertEqual(len(fixture["cases"]), 19)
        for case in fixture["cases"]:
            with self.subTest(time=case["time_utc"]):
                state = sun_at_utc(case["time_utc"])
                self.assertLess(angular_error(state["position_km"], case["position_km"]), 30)
                self.assertLess(abs(math.hypot(*state["position_km"])-math.hypot(*case["position_km"])), 12000)

    def test_seasons_and_distance_are_physical(self):
        winter = sun_at_utc("2026-12-21T12:00:00Z")
        summer = sun_at_utc("2026-06-21T12:00:00Z")
        self.assertLess(winter["declination_deg"], -23)
        self.assertGreater(summer["declination_deg"], 23)
        self.assertLess(winter["distance_au"], summer["distance_au"])
        for date in ("2026-03-20T12:00:00Z", "2026-09-23T00:00:00Z"):
            self.assertLess(abs(sun_at_utc(date)["declination_deg"]), .3)

    def test_random_dates_normalization_and_order_independence(self):
        rng = random.Random(45129)
        start = datetime(1800, 1, 1, tzinfo=timezone.utc)
        span = (datetime(2050, 1, 1, tzinfo=timezone.utc)-start).total_seconds()
        for _ in range(600):
            date = (start+timedelta(seconds=rng.random()*span)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            state = sun_at_utc(date)
            self.assertTrue(all(math.isfinite(v) for v in state["position_km"]))
            self.assertTrue(0 <= state["right_ascension_deg"] < 360)
            self.assertTrue(-24 < state["declination_deg"] < 24)
            self.assertTrue(.98 < state["distance_au"] < 1.02)
            self.assertAlmostEqual(math.hypot(*state["position_km"])/149597870.7, state["distance_au"], places=14)
            sun_at_utc("2000-01-01T12:00:00Z")
            self.assertEqual(state, sun_at_utc(date))

    def test_limits_calendar_and_invalid_formats(self):
        for date in ("1800-01-01T00:00:00Z", "2049-12-31T23:59:59.999Z", "2000-02-29T00:00:00Z"):
            self.assertEqual(sun_at_utc(date)["reference_frame"], "J2000-equatorial")
        for date in ("1799-12-31T23:59:59Z", "2050-01-01T00:00:00Z", "1900-02-29T00:00:00Z",
                     "2026-02-30T00:00:00Z", "2026-01-01T24:00:00Z", "2026-01-01T00:00:60Z",
                     "2026-01-01", "2026-01-01T00:00:00+01:00", None, True, 1):
            with self.subTest(date=date), self.assertRaises(ValueError):
                sun_at_utc(date)

    def test_millisecond_and_year_boundary_continuity(self):
        a = sun_at_utc("2026-12-31T23:59:59.999Z")["position_km"]
        b = sun_at_utc("2027-01-01T00:00:00.000Z")["position_km"]
        self.assertLess(math.hypot(*[x-y for x, y in zip(a, b)]), .04)
        self.assertGreater(math.hypot(*[x-y for x, y in zip(a, b)]), .02)

    def test_scene_updates_sun_without_mutating_saved_inputs(self):
        scene = {**copy.deepcopy(DEFAULT_SCENE), "sun_mode": "date"}
        before = copy.deepcopy(scene)
        initial = solar_scene_at_time(DEFAULT_ORBIT, scene, 0)
        later = solar_scene_at_time(DEFAULT_ORBIT, scene, 182*86400)
        self.assertGreater(angular_error(initial["sun_position_km"], later["sun_position_km"]), 170*3600)
        self.assertEqual(scene, before)
        self.assertEqual(later["sun_ephemeris"]["time_utc"], later["time_utc"])
        self.assertEqual(later["scene"], scene)
        for mode in (None, "manual"):
            manual = {**copy.deepcopy(DEFAULT_SCENE)}
            if mode:
                manual["sun_mode"] = mode
            self.assertEqual(solar_scene_at_time(DEFAULT_ORBIT, manual, 0)["sun_position_km"],
                             solar_scene_at_time(DEFAULT_ORBIT, manual, 182*86400)["sun_position_km"])

    def test_date_range_is_checked_for_entire_run(self):
        scene = {**DEFAULT_SCENE, "sun_mode": "date"}
        config = {**DEFAULT_ORBIT, "epoch_utc": "2049-12-31T00:00:00Z"}
        validate_scene_interval(config, scene, 3600)
        with self.assertRaises(ValueError):
            validate_scene_interval(config, scene, 86400)
        with self.assertRaises(ValueError):
            validate_scene({**scene, "sun_mode": "apparent"})


if __name__ == "__main__":
    unittest.main()
