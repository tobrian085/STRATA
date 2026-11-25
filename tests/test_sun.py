import copy
import math
import unittest

from spacecad.demo import plate
from spacecad.orbit import DEFAULT_ORBIT, EARTH_RADIUS_KM
from spacecad.sun import AU_KM, DEFAULT_SCENE, SUN_RADIUS_KM, analyze_scene, solar_scene, validate_scene


def setup(position=(7000, 0, 0), ra=0, dec=0, distance=1):
    return {"part_mode": "cartesian", "part_position_km": list(position),
            "sun": {"right_ascension_deg": ra, "declination_deg": dec, "distance_au": distance}}


class SunTests(unittest.TestCase):
    def test_axis_direction_and_distance(self):
        result = solar_scene(DEFAULT_ORBIT, setup())
        self.assertEqual(result["sun_position_km"], [AU_KM, 0, 0])
        self.assertEqual(result["sun_direction_body"], [1, 0, 0])
        self.assertAlmostEqual(result["part_sun_distance_km"], AU_KM-7000)
        self.assertFalse(result["earth_blocks_sun_center"])

    def test_earth_blocking_opposite_and_same_side(self):
        dark = solar_scene(DEFAULT_ORBIT, setup((-7000, 0, 0)))
        lit = solar_scene(DEFAULT_ORBIT, setup((7000, 0, 0)))
        self.assertTrue(dark["earth_blocks_sun_center"])
        self.assertEqual(dark["direct_irradiance_w_m2"], 0)
        self.assertGreater(lit["direct_irradiance_w_m2"], 1361)

    def test_transverse_ray_misses_earth(self):
        result = solar_scene(DEFAULT_ORBIT, setup((-7000, 10000, 0)))
        self.assertFalse(result["earth_blocks_sun_center"])

    def test_sun_rotation_changes_visibility(self):
        first = solar_scene(DEFAULT_ORBIT, setup())
        opposite = solar_scene(DEFAULT_ORBIT, setup(ra=180))
        self.assertFalse(first["earth_blocks_sun_center"])
        self.assertTrue(opposite["earth_blocks_sun_center"])

    def test_inverse_square_scaling(self):
        # Move the part to keep part-to-Sun distance exactly 1 AU or 2 AU.
        first = solar_scene(DEFAULT_ORBIT, setup((1000000, 0, 0), distance=(AU_KM+1000000)/AU_KM))
        second = solar_scene(DEFAULT_ORBIT, setup((1000000, 0, 0), distance=(2*AU_KM+1000000)/AU_KM))
        self.assertAlmostEqual(first["unoccluded_irradiance_w_m2"], 1361)
        self.assertAlmostEqual(second["unoccluded_irradiance_w_m2"], 1361/4)

    def test_orbit_location_follows_starting_angle(self):
        scene = copy.deepcopy(DEFAULT_SCENE)
        scene["sun"]["right_ascension_deg"] = 0
        scene["sun"]["declination_deg"] = 0
        first = solar_scene(DEFAULT_ORBIT, scene)
        second = solar_scene({**DEFAULT_ORBIT, "argument_of_latitude_deg": 180}, scene)
        self.assertFalse(first["earth_blocks_sun_center"])
        self.assertTrue(second["earth_blocks_sun_center"])

    def test_manual_position_does_not_follow_orbit_phase(self):
        scene = setup((7000, 8000, 9000))
        first = solar_scene(DEFAULT_ORBIT, scene)
        second = solar_scene({**DEFAULT_ORBIT, "argument_of_latitude_deg": 90}, scene)
        self.assertEqual(first, second)

    def test_part_inside_earth_or_sun_is_rejected(self):
        for xyz in ([0, 0, 0], [EARTH_RADIUS_KM, 0, 0], [AU_KM, 0, 0], [AU_KM+SUN_RADIUS_KM/2, 0, 0]):
            with self.subTest(xyz=xyz), self.assertRaises(ValueError):
                solar_scene(DEFAULT_ORBIT, setup(xyz))

    def test_invalid_settings_rejected(self):
        for value in (-1, 0, .001, 1001, float("nan"), True, "1"):
            scene = setup()
            scene["sun"]["distance_au"] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_scene(scene)
        for name, value in (("right_ascension_deg", 361), ("declination_deg", 91)):
            scene = setup()
            scene["sun"][name] = value
            with self.assertRaises(ValueError):
                validate_scene(scene)
        scene = setup()
        scene["part_position_km"] = [float("inf"), 0, 0]
        with self.assertRaises(ValueError):
            validate_scene(scene)

    def test_body_direction_has_unit_length_at_poles(self):
        for dec in (-90, 90):
            result = solar_scene(DEFAULT_ORBIT, setup(dec=dec))
            self.assertAlmostEqual(math.hypot(*result["sun_direction_body"]), 1)

    def test_center_ray_mask_reaches_surface_analysis(self):
        # +Z-facing unit plate and a Sun directly above +Z.
        model = {"schema_version": 1, "units": "m",
                 "components": [plate("p", "plate", 0, 0, 1, 1, 0)]}
        lit = analyze_scene(model, DEFAULT_ORBIT, setup((0, 0, 7000), dec=90), samples=1)
        dark = analyze_scene(model, DEFAULT_ORBIT, setup((0, 0, -7000), dec=90), samples=1)
        self.assertGreater(lit["total_incident_solar_w"], 1361)
        self.assertEqual(dark["total_incident_solar_w"], 0)
        self.assertEqual(dark["components"][0]["triangle_lit_fraction"], [0, 0])
        self.assertEqual(dark["components"][0]["lit_projected_area_m2"], 0)

    def test_input_is_not_mutated(self):
        before = copy.deepcopy(DEFAULT_SCENE)
        solar_scene(DEFAULT_ORBIT, DEFAULT_SCENE)
        self.assertEqual(DEFAULT_SCENE, before)


if __name__ == "__main__":
    unittest.main()
