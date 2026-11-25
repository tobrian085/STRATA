import hashlib
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from spacecad.server import WorkspaceServer
from spacecad.native import MAX_FILE_BYTES
import test_native as fixtures


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root/'index.html').write_text('workspace unchanged', encoding='utf-8')
        self.server = WorkspaceServer(('127.0.0.1', 0), self.root)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_port

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join(2)
        self.assertEqual((self.root/'index.html').read_text(), 'workspace unchanged')
        self.assertEqual([p.name for p in self.root.iterdir()], ['index.html'])
        self.temp.cleanup()

    def request(self, method='GET', path='/api/status', body=None, headers=None):
        connection = HTTPConnection('127.0.0.1', self.port, timeout=5)
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        status, data = response.status, response.read()
        connection.close()
        return status, data

    def test_local_status_and_static_workspace(self):
        status, data = self.request()
        self.assertEqual(status, 200); self.assertTrue(json.loads(data)['native_import'])
        self.assertEqual(self.request(path='/')[1], b'workspace unchanged')
        self.assertEqual(self.server.server_address[0], '127.0.0.1')

    def test_native_part_import_and_integrity(self):
        data = fixtures.container(fixtures.block('Contents/DisplayLists', fixtures.mesh_data()))
        status, result = self.request('POST', '/api/import', data, {'X-CAD-Filename':'part.SLDPRT', 'Origin':f'http://127.0.0.1:{self.port}'})
        packet = json.loads(result)
        self.assertEqual(status, 200, packet)
        self.assertEqual(packet['inspection']['mesh']['triangles'], 4)
        self.assertEqual(packet['model']['source']['sha256'], hashlib.sha256(data).hexdigest())
        self.assertEqual(packet['model']['source']['name'], 'part.SLDPRT')

    def test_cross_origin_and_rebinding_refused(self):
        self.assertEqual(self.request(headers={'Host':'attacker.invalid'})[0], 403)
        self.assertEqual(self.request('POST', '/api/import', b'x', {'Origin':'https://attacker.invalid','X-CAD-Filename':'p.SLDPRT'})[0], 403)

    def test_bad_names_sizes_and_geometry(self):
        for name in ('../part.SLDPRT', '..%5cpart.SLDPRT', 'part:stream.SLDPRT', 'part.txt'):
            with self.subTest(name=name):
                self.assertEqual(self.request('POST','/api/import',b'x',{'X-CAD-Filename':name})[0],400)
        self.assertEqual(self.request('POST','/api/import',b'',{'X-CAD-Filename':'p.SLDPRT','Content-Length':str(MAX_FILE_BYTES+1)})[0],413)
        self.assertEqual(self.request('POST','/api/import',b'not CAD',{'X-CAD-Filename':'p.SLDPRT'})[0],422)
        self.assertEqual(self.request('POST','/api/unknown',b'x')[0],404)

    def test_import_concurrency_is_bounded(self):
        self.server.import_slot.acquire()
        try:
            self.assertEqual(self.request('POST','/api/import',b'x',{'X-CAD-Filename':'p.SLDPRT'})[0],409)
        finally:
            self.server.import_slot.release()

    def test_serve_command_dispatch(self):
        from spacecad.__main__ import main
        with patch('spacecad.server.serve') as serve, patch('sys.argv',['spacecad','serve','--workspace',str(self.root),'--port','8773']):
            self.assertEqual(main(),0);serve.assert_called_once_with(self.root,8773)


if __name__ == '__main__': unittest.main()
