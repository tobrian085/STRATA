import json
from pathlib import Path
import socket
import tempfile
import unittest
from urllib.parse import urlsplit
from urllib.request import urlopen

from strata.desktop import local_workspace


class DesktopWorkspaceTests(unittest.TestCase):
    def test_workspace_service_has_the_window_lifetime(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / "index.html").write_text("<title>STRATA</title>", encoding="utf-8")
            with local_workspace(folder, 0) as url:
                parsed = urlsplit(url)
                self.assertEqual(parsed.hostname, "127.0.0.1")
                self.assertEqual(parsed.query, "desktop=1")
                with urlopen(url, timeout=3) as response:
                    self.assertEqual(response.read(), b"<title>STRATA</title>")
                with urlopen(f"http://{parsed.netloc}/api/status", timeout=3) as response:
                    self.assertTrue(json.load(response)["native_import"])
            with self.assertRaises(OSError):
                socket.create_connection((parsed.hostname, parsed.port), timeout=1)

    def test_incomplete_bundle_has_a_direct_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(FileNotFoundError, "Extract the full STRATA folder"):
                with local_workspace(Path(tmp), 0):
                    self.fail("An incomplete bundle must not start the service.")


if __name__ == "__main__":
    unittest.main()
