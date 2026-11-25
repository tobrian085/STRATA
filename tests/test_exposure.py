import copy
import json
import math
from pathlib import Path
import tempfile
import unittest

from spacecad.core import analyze, sample_points
from spacecad.demo import make_demo, plate
from spacecad.report import write_report


def model(*components):
    return {"schema_version": 1, "units": "m", "components": list(components)}


class ExposureTests(unittest.TestCase):
    def test_flat_plate_cosine_law(self):
        scene = model(plate("p", "plate", 0, 0, 1, 1, 0))
        for angle in (0, 30, 60, 90, 120):
            with self.subTest(angle=angle):
                radians = math.radians(angle)
                result = analyze(scene, (math.sin(radians), 0, math.cos(radians)))
                self.assertAlmostEqual(result["total_incident_solar_w"],
                                       1361 * max(0, math.cos(radians)), places=9)

    def test_two_plate_hand_computation(self):
        result = analyze(make_demo(), samples=8)
        front, blocker = result["components"]
        self.assertAlmostEqual(front["lit_projected_area_m2"], 0.75)
        self.assertAlmostEqual(blocker["lit_projected_area_m2"], 0.25)
        self.assertAlmostEqual(front["absorbed_solar_w"], 1361 * 0.75 * 0.4)
        self.assertIsNone(blocker["absorbed_solar_w"])
        self.assertAlmostEqual(result["total_incident_solar_w"], 1361)

    def test_total_shadow_and_blocker_behind(self):
        target = plate("a", "target", 0, 0, 1, 1, 0)
        blocker = plate("b", "blocker", 0, 0, 1, 1, 1)
        result = analyze(model(target, blocker))
        self.assertEqual(result["components"][0]["incident_solar_w"], 0)
        blocker = plate("b", "blocker", 0, 0, 1, 1, -1)
        result = analyze(model(target, blocker))
        self.assertAlmostEqual(result["components"][0]["incident_solar_w"], 1361)

    def test_partial_shadow_converges_to_analytic_area(self):
        target = plate("a", "target", 0, 0, 1, 1, 0)
        blocker = plate("b", "blocker", 0, 0, 0.37, 1, 0.2)
        value = analyze(model(target, blocker), samples=64)["components"][0]["lit_projected_area_m2"]
        self.assertLess(abs(value - 0.63), 0.01)

    def test_scale_invariance(self):
        scene = make_demo()
        for factor in (1e-5, 1000):
            scaled = copy.deepcopy(scene)
            for component in scaled["components"]:
                component["triangles"] = [[[x*factor for x in v] for v in tri]
                                          for tri in component["triangles"]]
            result = analyze(scaled, samples=8)
            self.assertAlmostEqual(result["total_incident_solar_w"] / factor**2, 1361, places=6)

    def test_uniform_sample_count(self):
        tri = [[0, 0, 0], [1, 0, 0], [0, 1, 0]]
        for n in (1, 3, 8):
            points = list(sample_points(tri, n))
            self.assertEqual(len(points), n*n)
            self.assertTrue(all(p[0] >= 0 and p[1] >= 0 and p[0]+p[1] < 1 for p in points))

    def test_missing_absorptance_stays_unknown(self):
        result = analyze(model(plate("p", "plate", 0, 0, 1, 1, 0)))
        self.assertIsNone(result["components"][0]["absorbed_solar_w"])
        self.assertTrue(any("absorptance" in w for w in result["warnings"]))

    def test_invalid_inputs_are_rejected(self):
        for field, value in (("units", "mm"), ("schema_version", 9)):
            bad = make_demo()
            bad[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                analyze(bad)
        for sun in ((0, 0, 0), (float("nan"), 0, 1), (0, 1)):
            with self.subTest(sun=sun), self.assertRaises(ValueError):
                analyze(make_demo(), sun)
        for samples in (0, 65, 1.2, True):
            with self.subTest(samples=samples), self.assertRaises(ValueError):
                analyze(make_demo(), samples=samples)
        for alpha in (-0.1, 1.1, float("nan"), True):
            bad = make_demo()
            bad["components"][0]["surface"]["solar_absorptance"] = alpha
            with self.subTest(alpha=alpha), self.assertRaises(ValueError):
                analyze(bad)

    def test_duplicate_ids_and_degenerate_triangles(self):
        bad = make_demo()
        bad["components"][1]["id"] = "plate"
        with self.assertRaises(ValueError):
            analyze(bad)
        bad = make_demo()
        bad["components"][0]["triangles"][0] = [[0, 0, 0]] * 3
        with self.assertRaises(ValueError):
            analyze(bad)

    def test_source_required_for_assigned_coefficient(self):
        bad = make_demo()
        bad["components"][0]["surface"]["source"] = None
        with self.assertRaises(ValueError):
            analyze(bad)

    def test_reports_escape_model_names(self):
        scene = make_demo()
        scene["components"][0]["name"] = '</script><script>alert("ROWS")</script>'
        result = analyze(scene)
        with tempfile.TemporaryDirectory() as folder:
            report = write_report(scene, result, folder)
            page = report.read_text(encoding="utf-8")
            self.assertNotIn(scene["components"][0]["name"], page)
            self.assertIn("&lt;/script&gt;", page)
            self.assertIn("\\u003c/script>", page)
            saved = json.loads((Path(folder) / "result.json").read_text(encoding="utf-8"))
            self.assertEqual(saved["total_incident_solar_w"], result["total_incident_solar_w"])


if __name__ == "__main__":
    unittest.main()
