import copy
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

from spacecad._vendor.sldprt.blocks import Block, SIGNATURE
from spacecad.native import import_sldprt, material_records, xml_root
from spacecad.import_report import write_import_report


def block(name, payload):
    name_bytes = bytes(((b << 4) | (b >> 4)) & 255 for b in name.encode("ascii"))
    encoder = zlib.compressobj(wbits=-15)
    compressed = encoder.compress(payload) + encoder.flush()
    return (SIGNATURE + struct.pack("<5I", 1, zlib.crc32(payload) & 0xFFFFFFFF,
                                   len(compressed), len(payload), len(name_bytes)) +
            name_bytes + compressed)


def container(*blocks):
    return bytes.fromhex("a1fe69d400000004") + b"".join(blocks)


def mesh_data(strips=None):
    if strips is None:
        a, b, c, d = (0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)
        strips = [(a, c, b), (a, b, d), (a, d, c), (b, c, d)]
    vertices = [p for strip in strips for p in strip]
    lengths = [len(strip) for strip in strips]
    entries = [
        (4, 8, lengths, "I"),
        (12, 100, [x for p in vertices for x in p], "f"),
        (12, 100, [], "f"),
        (4, 8, [0] * len(strips), "I"),
        (4, 8, [2*n-2 for n in lengths], "I"),
        (1, 8, [0] * len(strips), "B"),
    ]
    data = b""
    for size, kind, values, code in entries:
        count = len(values) // 3 if size == 12 else len(values)
        data += struct.pack("<4I", size, kind, 2, count)
        data += struct.pack("<" + code*len(values), *values)
    return data


MATERIAL_XML = """<?xml version="1.0"?>
<materials><classification><material name="Example Library|Example Alloy" matid="7">
<physicalproperties><DENS displayname="Density" value="1234"/></physicalproperties>
<swatchcolor><Optical Emission="0.1" Diffuse="0.6"/></swatchcolor>
</material></classification><configurationslist>
<configuration name="Default" material="Example Library|Example Alloy|7"/>
</configurationslist></materials>"""


class NativeTests(unittest.TestCase):
    def read(self, data):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "part.SLDPRT"
            source.write_bytes(data)
            before = hashlib.sha256(source.read_bytes()).hexdigest()
            result = import_sldprt(source)
            self.assertEqual(before, hashlib.sha256(source.read_bytes()).hexdigest())
            return result

    def test_tetrahedron_units_topology_and_volume(self):
        model, inspection, _ = self.read(container(block("Contents/DisplayLists", mesh_data())))
        q = inspection["mesh"]
        self.assertEqual(q["triangles"], 4)
        self.assertEqual(q["vertices"], 4)
        self.assertEqual(q["dimensions_mm"], [1000, 1000, 1000])
        self.assertEqual(q["boundary_edges"], 0)
        self.assertEqual(q["inconsistent_winding_edges"], 0)
        self.assertAlmostEqual(q["signed_shell_volumes_m3"][0], 1/6)
        self.assertEqual(model["units"], "m")

    def test_triangle_strip_alternating_winding(self):
        strip = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0)]
        _, inspection, _ = self.read(container(block("Contents/DisplayLists", mesh_data([strip]))))
        self.assertEqual(inspection["mesh"]["triangles"], 2)
        self.assertEqual(inspection["mesh"]["inconsistent_winding_edges"], 0)
        self.assertEqual(inspection["mesh"]["boundary_edges"], 4)

    def test_empty_compressed_blocks_are_verified(self):
        data = container(block("Contents/DisplayLists", mesh_data()), block("empty", b""))
        _, inspection, _ = self.read(data)
        self.assertEqual(inspection["streams"][1]["expanded_bytes"], 0)
        self.assertTrue(inspection["streams"][1]["crc_verified"])

    def test_corrupt_checksum_is_rejected(self):
        data = bytearray(container(block("Contents/DisplayLists", mesh_data())))
        data[8 + 10] ^= 0x01
        with self.assertRaisesRegex(ValueError, "CRC mismatch"):
            self.read(data)

    def test_truncated_file_is_rejected(self):
        data = container(block("Contents/DisplayLists", mesh_data()))
        with self.assertRaises(ValueError):
            self.read(data[:-10])

    def test_declared_expansion_limit(self):
        oversized = Block("huge", 0, 0, 0, 65*1024*1024)
        with self.assertRaisesRegex(ValueError, "limit"):
            oversized.inflate()

    def test_decompression_cannot_exceed_declared_length(self):
        encoder = zlib.compressobj(wbits=-15)
        raw = encoder.compress(b"A" * 10000) + encoder.flush()
        incorrect = Block("bad", 0, 0, len(raw), 1, _source=raw)
        with self.assertRaises(ValueError):
            incorrect.inflate()

    def test_duplicate_streams_are_rejected(self):
        part = block("Contents/DisplayLists", mesh_data())
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            self.read(container(part, part))

    def test_unsupported_container_is_explicit(self):
        with self.assertRaisesRegex(ValueError, "Unsupported SolidWorks container"):
            self.read(b"\xd0\xcf\x11\xe0" + b"\0" * 20)

    def test_missing_saved_mesh_is_explicit(self):
        with self.assertRaisesRegex(ValueError, "No supported saved display mesh"):
            self.read(container(block("Metadata", b"example")))

    def test_nonfinite_coordinates_are_rejected(self):
        strip = [(0, 0, 0), (float("nan"), 0, 0), (0, 1, 0)]
        with self.assertRaisesRegex(ValueError, "non-finite"):
            self.read(container(block("Contents/DisplayLists", mesh_data([strip]))))

    def test_material_utf16_records_without_assuming_surface_properties(self):
        data = container(block("Contents/DisplayLists", mesh_data()),
                         block("swXmlContents/MATERIALTREE", MATERIAL_XML.encode("utf-16")))
        model, inspection, _ = self.read(data)
        self.assertEqual(inspection["materials"][0]["name"], "Example Alloy")
        self.assertEqual(inspection["materials"][0]["properties"][0]["value_as_stored"], "1234")
        self.assertEqual(inspection["material_assignments"][0]["configuration"], "Default")
        component = model["components"][0]
        self.assertIsNone(component["material"]["name"])
        self.assertIsNone(component["surface"]["infrared_emittance"])
        self.assertIsNone(component["surface"]["solar_absorptance"])

    def test_entities_are_rejected_in_both_encodings(self):
        xml = '<!DOCTYPE a [<!ENTITY test "foo">]><a>&test;</a>'
        for encoding in ("utf-8", "utf-16"):
            with self.subTest(encoding=encoding), self.assertRaisesRegex(ValueError, "entities"):
                xml_root(xml.encode(encoding))

    def test_import_report_escapes_metadata_and_preserves_outputs(self):
        model, inspection, preview = self.read(container(block("Contents/DisplayLists", mesh_data())))
        inspection["source_file"] = "<script>bad()</script>"
        model["source"]["name"] = inspection["source_file"]
        with tempfile.TemporaryDirectory() as folder:
            report = write_import_report(model, inspection, preview, folder)
            page = report.read_text(encoding="utf-8")
            self.assertNotIn("<script>bad()", page)
            self.assertIn("&lt;script&gt;", page)
            self.assertIn("\\u003cscript>", page)
            self.assertEqual(json.loads((Path(folder) / "model.json").read_text())["units"], "m")
            with self.assertRaisesRegex(ValueError, "already exists"):
                write_import_report(model, inspection, preview, folder)

    def test_local_rocket_fixture_when_available(self):
        source = Path(__file__).resolve().parents[1] / "CAD Files FOR DEVELOPMENT ONLY" / "Rocket (Model 1).SLDPRT"
        if not source.exists():
            self.skipTest("User's private CAD fixture is not distributed.")
        before = hashlib.sha256(source.read_bytes()).hexdigest()
        if before != "bf15adc1ed9eccfafe8867b313014ed5bb0c88f0a3c317f36bbc8208800c0dd7":
            self.skipTest("User fixture changed; review the new file independently.")
        _, inspection, preview = import_sldprt(source)
        self.assertEqual(inspection["mesh"]["triangles"], 748)
        self.assertEqual(inspection["mesh"]["boundary_edges"], 0)
        self.assertEqual(len(inspection["streams"]), 40)
        self.assertEqual(inspection["materials"][0]["name"], "Titanium Ti-8Mn, Annealed")
        self.assertIsNotNone(preview)
        self.assertEqual(before, hashlib.sha256(source.read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()
