import hashlib
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import unittest

from spacecad.native import import_sldprt
from spacecad.server import WorkspaceServer
import test_native as fixtures


class ImportRegressionTests(unittest.TestCase):
    def read(self, data):
        return fixtures.NativeTests().read(data)

    def test_file_identifier_is_not_a_magic_signature(self):
        data=fixtures.container(fixtures.block('Contents/DisplayLists',fixtures.mesh_data()))
        for file_id in (b'\xef\x08\x6f\x52',b'\0'*4,b'ABCD',b'\xff'*4):
            with self.subTest(file_id=file_id):
                _,inspection,_=self.read(file_id+data[4:])
                self.assertEqual(inspection['mesh']['triangles'],4)
                self.assertTrue(inspection['mesh']['all_block_crcs_verified'])

    def test_different_file_id_still_requires_supported_version(self):
        data=fixtures.container(fixtures.block('Contents/DisplayLists',fixtures.mesh_data()))
        with self.assertRaisesRegex(ValueError,'Unsupported SolidWorks container'):
            self.read(b'ABCD\0\0\0\x05'+data[8:])

    def test_version_word_alone_is_not_a_recognized_container(self):
        with self.assertRaisesRegex(ValueError,'block directory'):
            self.read(b'ABCD\0\0\0\x04'+b'not a SolidWorks block directory')

    def test_different_file_id_does_not_bypass_checksum(self):
        data=bytearray(fixtures.container(fixtures.block('Contents/DisplayLists',fixtures.mesh_data())))
        data[:4]=b'\xef\x08\x6f\x52';data[8+10]^=1
        with self.assertRaisesRegex(ValueError,'CRC mismatch'):self.read(data)

    def test_repeated_vertex_display_triangles_are_omitted_and_recorded(self):
        a,b,c,d=(0,0,0),(1,0,0),(0,1,0),(0,0,1)
        # An isolated point used only by a zero-area triangle must not change
        # dimensions or introduce an orphan analysis vertex.
        strips=[(a,c,b),(a,b,d),(a,d,c),(b,c,d),((99,99,99),a,a)]
        model,inspection,_=self.read(fixtures.container(fixtures.block('Contents/DisplayLists',fixtures.mesh_data(strips))))
        mesh=inspection['mesh']
        self.assertEqual(mesh['saved_triangle_count'],5)
        self.assertEqual(mesh['omitted_repeated_vertex_triangles'],1)
        self.assertEqual(mesh['triangles'],4)
        self.assertEqual(mesh['vertices'],4)
        self.assertEqual(mesh['dimensions_mm'],[1000,1000,1000])
        self.assertEqual(mesh['boundary_edges'],0)
        self.assertAlmostEqual(mesh['signed_shell_volumes_m3'][0],1/6)
        self.assertTrue(any('exactly repeated vertices' in w for w in model['import_warnings']))

    def test_only_repeated_vertex_triangles_are_rejected(self):
        with self.assertRaisesRegex(ValueError,'no nondegenerate'):
            self.read(fixtures.container(fixtures.block('Contents/DisplayLists',fixtures.mesh_data([[(0,0,0),(0,0,0),(1,0,0)]]))))

    def test_distinct_collapsed_or_collinear_vertices_are_not_silently_removed(self):
        for strip in [[(0,0,0),(.25e-9,0,0),(0,1,0)],[(0,0,0),(1,0,0),(2,0,0)]]:
            with self.subTest(strip=strip),self.assertRaises(ValueError):
                self.read(fixtures.container(fixtures.block('Contents/DisplayLists',fixtures.mesh_data([strip]))))

    def test_private_spacex_fixture_when_available(self):
        source=Path(__file__).resolve().parents[1]/'CAD Files FOR DEVELOPMENT ONLY'/'spacex.SLDPRT'
        if not source.exists():self.skipTest("User's private CAD fixture is not distributed.")
        expected='419cb61ddb2166efdea09e09bf8cd2a9c2f77ebc33d5ae59ff58b0d8a09624bb'
        if hashlib.sha256(source.read_bytes()).hexdigest()!=expected:self.skipTest('Fixture changed; review independently.')
        model,inspection,preview=import_sldprt(source);mesh=inspection['mesh']
        for name,value in {'triangles':25350,'saved_triangle_count':25446,'omitted_repeated_vertex_triangles':96,'vertices':12683,'mesh_tables':192,'boundary_edges':16,'nonmanifold_edges':0,'inconsistent_winding_edges':0,'duplicate_faces':0}.items():
            self.assertEqual(mesh[name],value,name)
        self.assertEqual(len(inspection['streams']),42)
        self.assertTrue(all(s['crc_verified'] for s in inspection['streams']))
        self.assertIsNotNone(preview)
        self.assertEqual(len(model['components'][0]['triangles']),25350)
        self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(),expected)

    def test_local_http_import_accepts_new_file_id_and_zero_area_stitching(self):
        strips=[[(0,0,0),(1,0,0),(0,1,0)],[(0,0,0),(0,0,0),(2,0,0)]]
        original=fixtures.container(fixtures.block('Contents/DisplayLists',fixtures.mesh_data(strips)))
        data=b'\xef\x08\x6f\x52'+original[4:]
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);(root/'index.html').write_text('workspace unchanged',encoding='utf-8')
            server=WorkspaceServer(('127.0.0.1',0),root);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                conn=HTTPConnection('127.0.0.1',server.server_port,timeout=5)
                conn.request('POST','/api/import',data,{'X-CAD-Filename':'new-part.SLDPRT'})
                response=conn.getresponse();packet=json.loads(response.read());conn.close()
                self.assertEqual(response.status,200,packet)
                self.assertEqual(packet['inspection']['mesh']['triangles'],1)
                self.assertEqual(packet['inspection']['mesh']['omitted_repeated_vertex_triangles'],1)
                self.assertEqual(packet['model']['source']['sha256'],hashlib.sha256(data).hexdigest())
                self.assertEqual((root/'index.html').read_text(encoding='utf-8'),'workspace unchanged')
                self.assertEqual([p.name for p in root.iterdir()],['index.html'])
            finally:server.shutdown();server.server_close();thread.join(2)
