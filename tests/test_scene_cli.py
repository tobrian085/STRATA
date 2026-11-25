import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from spacecad.__main__ import main
from spacecad.demo import plate
from spacecad.orbit import DEFAULT_ORBIT, circular_orbit


class SceneCliTests(unittest.TestCase):
    def run_scene(self, folder, distance=1, timed=False, invalid_time=False, date_sun=False, date_epoch=None):
        root = Path(folder)
        model = {"schema_version": 1, "units": "m",
                 "components": [plate("p", "plate", 0, 0, 1, 1, 0)]}
        setup = {**circular_orbit(DEFAULT_ORBIT), "scene": {
            "part_mode": "cartesian", "part_position_km": [0, 0, 7000],
            "sun": {"right_ascension_deg": 0, "declination_deg": 90, "distance_au": distance}}}
        if timed:
            period = setup["period_s"]
            setup["scene"]["part_mode"] = "orbit"
            setup["scene"]["sun"]["right_ascension_deg"] = 180
            setup["scene"]["sun"]["declination_deg"] = 0
            setup["playback"] = {"elapsed_s": period / 2, "duration_s": period, "rate": 60}
            setup["state_at_time"] = {"position_km": [999, 999, 999]}
            if invalid_time:
                setup["playback"]["elapsed_s"] = period + 1
        if date_sun:
            setup["scene"]["sun_mode"] = "date"
            setup["playback"] = {"elapsed_s": 182*86400, "duration_s": 366*86400, "rate": 60}
            if date_epoch:
                setup["orbit"]["epoch_utc"] = date_epoch
        (root/"model.json").write_text(json.dumps(model), encoding="utf-8")
        (root/"scene.json").write_text(json.dumps(setup), encoding="utf-8")
        args = ["spacecad", "analyze", str(root/"model.json"), "--scene", str(root/"scene.json"),
                "--samples", "1", "--output", str(root/"result")]
        with patch("sys.argv", args), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return main()

    def test_saved_scene_drives_report_exposure(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.run_scene(folder), 0)
            result = json.loads((Path(folder)/"result"/"result.json").read_text())
            self.assertGreater(result["total_incident_solar_w"], 1361)
            self.assertAlmostEqual(result["scene"]["sun_direction_body"][2], 1)
            self.assertTrue((Path(folder)/"result"/"report.html").exists())

    def test_invalid_scene_does_not_create_result(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.run_scene(folder, distance=0), 2)
            self.assertFalse((Path(folder)/"result").exists())

    def test_saved_elapsed_time_drives_analysis_without_double_phase(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.run_scene(folder, timed=True), 0)
            result = json.loads((Path(folder)/"result"/"result.json").read_text())
            self.assertFalse(result["scene"]["earth_blocks_sun_center"])
            self.assertLess(result["scene"]["part_position_km"][0], -6800)
            self.assertGreater(result["scene"]["elapsed_s"], 2800)
            saved = json.loads((Path(folder)/"scene.json").read_text())
            self.assertEqual(saved["orbit"]["argument_of_latitude_deg"], 0)
            self.assertEqual(saved["state_at_time"]["position_km"], [999, 999, 999])

    def test_invalid_saved_time_does_not_create_result(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.run_scene(folder, timed=True, invalid_time=True), 2)
            self.assertFalse((Path(folder)/"result").exists())

    def test_date_based_saved_time_drives_scene_analysis(self):
        from spacecad.ephemeris import sun_at_utc
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.run_scene(folder, date_sun=True), 0)
            result = json.loads((Path(folder)/"result"/"result.json").read_text())
            self.assertEqual(result["scene"]["time_utc"], "2027-05-17T00:00:00.000Z")
            expected = sun_at_utc(result["scene"]["time_utc"])["position_km"]
            for a, b in zip(result["scene"]["sun_position_km"], expected):
                self.assertAlmostEqual(a, b, places=6)

    def test_date_based_run_outside_model_coverage_has_no_output(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.run_scene(folder, date_sun=True, date_epoch="2049-12-31T00:00:00Z"), 2)
            self.assertFalse((Path(folder)/"result").exists())
