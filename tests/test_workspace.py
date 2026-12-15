from pathlib import Path
import contextlib
import io
import json
import re
import tempfile
import unittest
from unittest.mock import patch

from spacecad.workspace import UI_ASSETS, refresh_workspace, write_workspace
import test_native as fixtures


class WorkspaceTests(unittest.TestCase):
    def test_default_workspace_includes_playback_sun_and_options(self):
        model, inspection, preview = fixtures.NativeTests().read(
            fixtures.container(fixtures.block("Contents/DisplayLists", fixtures.mesh_data())))
        with tempfile.TemporaryDirectory() as folder:
            timed = Path(folder)
            write_workspace(model, inspection, preview, timed)
            self.assertIn('id="time-play"', (timed / "index.html").read_text(encoding="utf-8"))
            self.assertTrue((timed / "time_math.js").exists())
            refresh_workspace(timed)
            page = (timed / "index.html").read_text(encoding="utf-8")
            self.assertRegex(page, r'src="playback_setup.js\?v=[0-9a-f]{12}"')
            versioned = re.findall(r'(?:src|href)="([^"?]+)\?v=[0-9a-f]{12}"', page)
            self.assertCountEqual(versioned, [name for name in UI_ASSETS if not name.endswith('_worker.js')])
            self.assertTrue((timed / "sun_response_worker.js").is_file())
            self.assertRegex(page, r'src="material_library.js\?v=[0-9a-f]{12}"')
            self.assertTrue((timed / "material_library.js").exists())
            self.assertIn('id="thermal-material-library"', page)
            self.assertIn('id="thermal-surface-library"', page)
            self.assertIn('id="thermal-material-manual"', page)
            self.assertTrue((timed / "thermal_picker.js").exists())
            self.assertTrue((timed / "thermal_worker.js").exists())
            self.assertTrue((timed / "validation/report.html").exists())
            self.assertIn('id="theme-mode"', page)
            self.assertIn('id="annual-window"', page)
            self.assertIn('id="view-menu"', page)
            self.assertTrue((timed / "windows.js").exists())
            controller = (timed / "playback_setup.js").read_text(encoding="utf-8")
            self.assertIn("°", controller)
            self.assertNotIn("\u00c2", controller)
            self.assertTrue((timed / "workspace.css").exists())
            self.assertFalse((timed / "orbit_setup.js").exists())
            self.assertFalse((timed / "orbit_setup.css").exists())
            self.assertIn('id="settings-window"', page)
            self.assertIn('id="sun-mode"', page)
            data = json.loads(re.search(r'id="bootstrap">(.*?)</script>', page, re.S)[1])
            self.assertEqual(data["initial_scene"]["sun_mode"], "date")
            self.assertTrue(data["initial_setup"]["orbit"]["j2"])

    def test_workspace_command_uses_current_app_with_or_without_old_flag(self):
        from spacecad.__main__ import main
        packet = fixtures.NativeTests().read(
            fixtures.container(fixtures.block("Contents/DisplayLists", fixtures.mesh_data())))
        with tempfile.TemporaryDirectory() as folder:
            for index, flags in enumerate(([], ["--time"])):
                root = Path(folder) / str(index)
                args = ["spacecad", "workspace", "fixture.SLDPRT", "--output", str(root), *flags]
                with patch("spacecad.native.import_sldprt", return_value=packet), patch("sys.argv", args), contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(main(), 0)
                page = (root / "index.html").read_text(encoding="utf-8")
                self.assertIn('id="time-play"', page)
                self.assertIn('id="settings-window"', page)

    def test_workspace_command_can_start_without_a_model(self):
        from spacecad.__main__ import main

        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            args = ["strata", "workspace", "--output", str(root)]
            with patch("sys.argv", args), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(main(), 0)
            page = refresh_workspace(root).read_text(encoding="utf-8")
            boot = json.loads(re.search(r'id="bootstrap">(.*?)</script>', page, re.S)[1])
            self.assertIsNone(boot["model"])
            self.assertNotIn("model_name", boot)
            self.assertNotIn("geometry", boot)
            self.assertFalse((root / "geometry").exists())
            self.assertIn('id="model-strip" hidden', page)

    def test_embedded_geometry_and_simulation_assets(self):
        model, inspection, preview = fixtures.NativeTests().read(
            fixtures.container(fixtures.block("Contents/DisplayLists", fixtures.mesh_data())))
        with tempfile.TemporaryDirectory() as folder:
            entry = write_workspace(model, inspection, preview, folder)
            page = entry.read_text(encoding="utf-8")
            geometry = (Path(folder) / "geometry" / "report.html").read_text(encoding="utf-8")
            self.assertIn("Simulation workspace", page)
            self.assertIn('href="geometry/report.html"', page)
            self.assertIn('href="../index.html"', geometry)
            self.assertNotIn("BOOTSTRAP_JSON", page)
            self.assertNotIn('id="view"', page)
            self.assertIn('id="geometry-view"', page)
            self.assertIn('id="orbit-view"', page)
            self.assertNotIn('id="geometry-yaw"', page)
            self.assertNotIn('id="geometry-pitch"', page)
            self.assertNotIn('id="geometry-zoom"', page)
            self.assertIn('max="1000000" step="1"', page)
            self.assertRegex(page, r'src="geometry_view.js\?v=[0-9a-f]{12}"')
            self.assertNotIn("Open geometry window", page)
            data = json.loads(re.search(r'id="bootstrap">(.*?)</script>', page, re.S)[1])
            self.assertEqual(data["model"]["components"][0]["triangles"], model["components"][0]["triangles"])
            self.assertNotIn('id="options-open"', page)
            self.assertIn('id="workspace-empty"', page)
            self.assertIn('id="import-file"', page)
            self.assertEqual(data["geometry"]["dimensions_mm"], [1000, 1000, 1000])
            self.assertTrue((Path(folder) / "orbit_math.js").exists())
            self.assertTrue((Path(folder) / "scene_math.js").exists())
            self.assertTrue((Path(folder) / "scene_view.js").exists())
            self.assertTrue((Path(folder) / "example-scene.json").exists())
            self.assertIn('id="sun-ra"', page)
            self.assertIn('id="part-mode"', page)
            self.assertIn('id="phase-slider"', page)
            self.assertTrue((Path(folder) / "mesh_render.js").exists())
            self.assertEqual(data["initial_scene"]["part_mode"], "orbit")
            self.assertTrue((Path(folder) / "example-orbit.json").exists())
            with self.assertRaises(ValueError):
                write_workspace(model, inspection, preview, folder)

    def test_refresh_preserves_saved_model_and_user_setup(self):
        model, inspection, preview = fixtures.NativeTests().read(
            fixtures.container(fixtures.block("Contents/DisplayLists", fixtures.mesh_data())))
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            write_workspace(model, inspection, preview, root)
            custom = root / "my-saved-orbit.json"
            custom.write_text('{"user_note":"keep"}', encoding="utf-8")
            protected = [custom, root/"example-orbit.json", root/"example-scene.json", root/"geometry"/"model.json",
                         root/"geometry"/"import.json", root/"geometry"/"report.html"]
            before = {path: path.read_bytes() for path in protected}
            refresh_workspace(root)
            self.assertEqual(before, {path: path.read_bytes() for path in protected})
            self.assertTrue((root/"geometry_view.js").exists())


if __name__ == "__main__":
    unittest.main()
