import copy
import hashlib
import math
from pathlib import Path
import struct
import tempfile
import unittest

from spacecad.assembly import (assembly_tree, colorref, decode_assembly, directory,
                               import_sldasm, matrix, placed, visual_payload)
from spacecad.core import analyze, validate
from spacecad.native import import_solidworks
from spacecad.workspace import write_workspace
import test_native as fixtures


def frame(text):
    data = text.encode('utf-16le')
    n = len(data)//2
    return b'\xff\xfe\xff'+(bytes([n]) if n < 255 else b'\xff'+struct.pack('<H', n))+data


def fixture():
    names = ['Part-1@Assembly', 'Part-2@Assembly']
    transforms = ['0 1 0 0 -1 0 0 0 0 0 1 0 2 3 4 1',
                  '-1 0 0 0 0 1 0 0 0 0 1 0 -2 -3 -4 1']
    refs = ''.join(f'<swReference id="r{i}" swName="Part" swReferenceNumber="{i+1}" swID="{i}" swModelRef="part" '
                   f'swConfigurationName="Default" swConfigurationId="0" swHidden="NO" swSuppressed="NO" '
                   f'swFlexible="NO" swIsVirtualComponent="NO" swTransform="{transforms[i]}"/>' for i in range(2))
    colors = ''.join(f'<swProperty swReference="{name}" swColor="{color} 0 12632256 1 1 0.5 0.3125 0 0"/>'
                     for name, color in zip(names, [255, 65535]))
    xml = f'''<swSolidWorks><swHeader><swFile id="asmfile" swDocType="ASSEMBLY"/>
    <swFile id="partfile" swDocType="PART"/></swHeader><swModelList>
    <swModel id="part" swFileRef="partfile" swConfigurationName="Default" swConfigurationId="0" swLastModifiedStamp="17"/>
    <swModel id="asm" swFileRef="asmfile" swName="Assembly">{refs}<swPropertyList>{colors}</swPropertyList></swModel>
    </swModelList><swConfigurationList><swConfiguration swMostRecentConfiguration="YES" swName="Default"
    swConfigurationNeedsUpdate="NO" swDefeatureConfiguration="NO" swModelRef="asm"><swDisplayStateList swCompNameList="0,1,">
    <swDisplayState swShowState="Yes,Yes,"/></swDisplayStateList></swConfiguration></swConfigurationList></swSolidWorks>'''.encode()
    records, mesh = struct.pack('<3I', 2, 2, 2), b''
    for i, name in enumerate(names):
        key = f'KEY0000{i}'.encode()
        records += struct.pack('<I', i+1)+frame(name)+struct.pack('<I', 17)+bytes(16)+key+frame('000-000-002')+struct.pack('<5I', i, 1, 10+i, 80, 6)
        mesh += struct.pack('<I', i)+key+struct.pack('<I', 1)+struct.pack('<10I', 4, 4, 1, 0, 0, 123, 0, 0, 0, 0)+fixtures.mesh_data()
    return {'swXmlContents/COMPINSTANCETREE': xml, 'FaceTessellations/Directory': records,
            'FaceTessellations/000-000-002': mesh, 'Contents/DisplayLists': b''}


class AssemblyTests(unittest.TestCase):
    def test_instances_rotate_translate_reuse_mirror_and_color(self):
        streams = fixture()
        before = copy.deepcopy(streams)
        configuration, components, stats = decode_assembly(streams)
        self.assertEqual(streams, before)
        self.assertEqual(configuration, 'Default')
        self.assertEqual([s['triangles'] for s in stats], [4, 4])
        self.assertEqual(components[0]['appearance']['color_rgb'], [1, 0, 0])
        self.assertEqual(components[1]['appearance']['color_rgb'], [1, 1, 0])
        self.assertEqual(components[0]['triangles'][0], [[2, 3, 4], [1, 3, 4], [2, 4, 4]])
        # Reflection swaps winding so outward normals and signed volume survive.
        self.assertEqual(components[1]['triangles'][0], [[-2, -3, -4], [-3, -3, -4], [-2, -2, -4]])
        for c in components:
            volume = sum(sum(a[i]*((b[(i+1)%3]*d[(i+2)%3])-(b[(i+2)%3]*d[(i+1)%3])) for i in range(3))/6 for a,b,d in c['triangles'])
            self.assertAlmostEqual(volume, 1/6)
            self.assertIsNone(c['surface']['solar_absorptance'])
        model = {'schema_version': 1, 'units': 'm', 'components': components}
        a = analyze(model, samples=1)
        for c in components:
            c['appearance']['color_rgb'] = [0, 0, 1]
        self.assertEqual(analyze(model, samples=1), a, 'Appearance cannot change physical results')

    def test_transform_rejection(self):
        for text in ('', 'nan '*16, '1 '*16,
                     '2 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1',
                     '1 0 0 1 0 1 0 0 0 0 1 0 0 0 0 1'):
            with self.subTest(text=text), self.assertRaises(ValueError): matrix(text)
        transform, reflected = matrix('1 0 0 0 0 1 0 0 0 0 1 0 0.001 0 0 1')
        self.assertFalse(reflected)
        self.assertEqual(placed([0, 0, 0], transform), [.001, 0, 0])

    def test_xml_refuses_incomplete_or_unsupported_states(self):
        xml = fixture()['swXmlContents/COMPINSTANCETREE']
        cases = [(b'swModelRef="part"', b'swModelRef="missing"'),
                 (b'swDocType="PART"', b'swDocType="ASSEMBLY"'),
                 (b'swHidden="NO"', b'swHidden="YES"'),
                 (b'swSuppressed="NO"', b'swSuppressed="YES"'),
                 (b'swFlexible="NO"', b'swFlexible="YES"'),
                 (b'swIsVirtualComponent="NO"', b'swIsVirtualComponent="YES"'),
                 (b'swConfigurationNeedsUpdate="NO"', b'swConfigurationNeedsUpdate="YES"'),
                 (b'swMostRecentConfiguration="YES"', b'swMostRecentConfiguration="NO"'),
                 (b'swReferenceNumber="2"', b'swReferenceNumber="1"'),
                 (b'id="r1"', b'id="r0"'),
                 (b'Yes,Yes,', b'Yes,No,'),
                 (b'0,1,', b'0,2,'),
                 (b'255 0 12632256', b'16777216 0 12632256')]
        for old, new in cases:
            with self.subTest(old=old), self.assertRaises(ValueError): assembly_tree(xml.replace(old, new))
        for data in (b'<broken', b'<!DOCTYPE a><a/>'):
            with self.assertRaises(ValueError): assembly_tree(data)
        with self.assertRaises(ValueError):
            assembly_tree(xml.replace(b'swName="Assembly"', b'swName="Assembly" swAssemblyFeatureEffectedComponents="0"'))

    def test_cache_integrity_coverage_and_framing(self):
        original = fixture()
        mutations = []
        for key in original:
            if key != 'Contents/DisplayLists':
                s = dict(original); del s[key]; mutations.append(s)
        s = dict(original); s['FaceTessellations/Directory'] = s['FaceTessellations/Directory'][:-1]; mutations.append(s)
        s = dict(original); s['FaceTessellations/Directory'] += b'x'; mutations.append(s)
        s = dict(original); s['FaceTessellations/Directory'] = s['FaceTessellations/Directory'].replace(struct.pack('<I', 17), struct.pack('<I', 18)); mutations.append(s)
        for offset, value in [(0, 9), (12, 2), (16, 999)]:
            s = dict(original); b = bytearray(s['FaceTessellations/000-000-002']); struct.pack_into('<I', b, offset, value)
            s['FaceTessellations/000-000-002'] = bytes(b); mutations.append(s)
        s = dict(original); s['FaceTessellations/000-000-002'] += fixtures.mesh_data(); mutations.append(s)
        s = dict(original); s['FaceTessellations/000-000-002'] += b'KEY00000'; mutations.append(s)
        for i, s in enumerate(mutations):
            with self.subTest(i=i), self.assertRaises(ValueError): decode_assembly(s)
        with self.assertRaises(ValueError): directory(struct.pack('<3I', 2, 2, 99999))

    def test_unresolved_colors_stay_unassigned(self):
        s = fixture();s['swXmlContents/COMPINSTANCETREE'] = s['swXmlContents/COMPINSTANCETREE'].replace(b'swColor=', b'other=')
        _, components, stats = decode_assembly(s)
        self.assertTrue(all('appearance' not in c for c in components))
        self.assertTrue(all(s['color_rgb'] is None for s in stats))

    def test_colorref_and_complete_visual_payload(self):
        self.assertEqual(colorref(0x563412), [0x12/255, 0x34/255, 0x56/255])
        for invalid in (-1, 0x1000000, 1.5, True):
            with self.assertRaises(ValueError): colorref(invalid)
        payload = struct.pack('<3I', 0xff0000, 0, 0xc0c0c0)+frame('')+frame('Steel')+struct.pack('<6dI', 1, 1, .5, .25, 0, 0, 0)
        payload += bytes(20)+frame('')+bytes(16)+frame('color')+bytes(81)+frame('color.p2m')+bytes(12)+frame('')
        self.assertEqual(visual_payload(payload, 0), ([0, 0, 1], len(payload)))
        with self.assertRaises(ValueError): visual_payload(payload[:-1], 0)

    def test_file_dispatch_crc_and_workspace_colors(self):
        streams = fixture()
        data = bytes.fromhex('3124724400000004')+b''.join(fixtures.block(k,v) for k,v in streams.items())
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/'test.SLDASM';path.write_bytes(data)
            model, inspection, preview = import_solidworks(path)
            self.assertEqual(inspection['mesh']['triangles'], 8)
            self.assertEqual(path.read_bytes(), data)
            entry = write_workspace(model, inspection, preview, Path(d)/'app')
            self.assertIn('2 components · saved CAD colors', entry.read_text(encoding='utf-8'))
            self.assertIn('"color_rgb": [1.0, 0.0, 0.0]', entry.read_text(encoding='utf-8'))
            corrupt = bytearray(data); corrupt[18] ^= 1; path.write_bytes(corrupt)
            with self.assertRaises(ValueError): import_sldasm(path)

    def test_appearance_validation(self):
        _, components, _ = decode_assembly(fixture())
        model = {'schema_version': 1, 'units': 'm', 'components': components}
        for color in ([0, 0], [2, 0, 0], [math.nan, 0, 0], [True, 0, 0]):
            components[0]['appearance']['color_rgb'] = color
            with self.assertRaises(ValueError): validate(model)


class LocalPistonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.path = Path(__file__).resolve().parents[1]/'CAD Files FOR DEVELOPMENT ONLY'/'Piston.SLDASM'
        if not cls.path.exists(): raise unittest.SkipTest('User CAD fixture remains local and is not distributed')
        cls.before = hashlib.sha256(cls.path.read_bytes()).hexdigest()
        cls.model, cls.inspection, _ = import_sldasm(cls.path)

    def test_full_geometry_and_colors(self):
        i = self.inspection
        self.assertEqual(i['mesh']['triangles'], 16496)
        self.assertEqual(i['mesh']['mesh_tables'], 200)
        self.assertEqual(len(i['streams']), 43)
        self.assertEqual(i['mesh']['connected_shells'], 4)
        for field in ('boundary_edges','nonmanifold_edges','inconsistent_winding_edges','duplicate_faces'):
            self.assertEqual(i['mesh'][field], 0)
        self.assertEqual([c['appearance']['color_rgb'] for c in self.model['components']], [[0,0,1],[1,0,0],[1,1,0],[0,1,0]])
        self.assertEqual([c['triangles'] for c in i['components']], [3750,6170,480,6096])

    def test_geometry_within_saved_cad_assembly_enclosure(self):
        # A second native record, not a bound computed from the tessellation.
        lo = [-.03494155306842964,-.03282406062387065,-.006070635952381269]
        hi = [.09205844693157036,.2328397714354116,.1275611339862011]
        for c in self.model['components']:
            for t in c['triangles']:
                for v in t:
                    for k in range(3): self.assertTrue(lo[k]-2e-8 <= v[k] <= hi[k]+2e-8)
        self.assertEqual(self.before, 'e18cc416854a0e42b04a0f383217d0e406d77d31f26596c4551b3df6ff4715f7')
        self.assertEqual(hashlib.sha256(self.path.read_bytes()).hexdigest(), self.before)


if __name__ == '__main__': unittest.main()
