"""Loopback-only workspace host with the existing native SolidWorks importer.

Uploads are decoded in temporary storage and never replace workspace/source files.
No third-party service, installed CAD application or external reference lookup.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path, PureWindowsPath
import tempfile
import threading
from urllib.parse import unquote, urlsplit

from .native import MAX_FILE_BYTES, import_solidworks


class WorkspaceServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, folder):
        self.import_slot = threading.BoundedSemaphore(1)
        super().__init__(address, partial(WorkspaceHandler, directory=str(Path(folder).resolve())))


class WorkspaceHandler(SimpleHTTPRequestHandler):
    def local_request(self):
        port = self.server.server_address[1]
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        return host in hosts and (origin is None or origin == "http://"+host)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def packet(self, status, value):
        body = json.dumps(value, allow_nan=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.local_request():
            self.packet(403, {"error": "Only this local workspace may use the service."})
        elif urlsplit(self.path).path == "/api/status":
            self.packet(200, {"service": "spacecad-local", "native_import": True})
        else:
            super().do_GET()

    def do_POST(self):
        if not self.local_request():
            self.packet(403, {"error": "Only this local workspace may import a model."})
            return
        if self.path != "/api/import":
            self.packet(404, {"error": "Unknown workspace action."})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_FILE_BYTES:
                self.packet(413, {"error": "Choose a nonempty CAD file no larger than 64 MiB."})
                return
            name = unquote(self.headers.get("X-CAD-Filename", ""))
            if (not name or any(c in name for c in '\x00<>:"/\\|?*') or len(name) > 240 or
                    Path(name).name != name or PureWindowsPath(name).name != name or
                    Path(name).suffix.lower() not in (".sldprt", ".sldasm")):
                self.packet(400, {"error": "Choose a .SLDPRT part or .SLDASM assembly."})
                return
            if not self.server.import_slot.acquire(blocking=False):
                self.packet(409, {"error": "Another model is being imported. Try again when it finishes."})
                return
            try:
                self.connection.settimeout(30)
                data = self.rfile.read(size)
                if len(data) != size:
                    raise ValueError("The file upload was incomplete.")
                with tempfile.TemporaryDirectory(prefix="spacecad-import-") as folder:
                    source = Path(folder)/name
                    source.write_bytes(data)
                    model, inspection, _ = import_solidworks(source)
                self.packet(200, {"model": model, "inspection": inspection})
            finally:
                self.server.import_slot.release()
        except (ValueError, OSError, TimeoutError) as error:
            self.packet(422, {"error": str(error)})
        except Exception:
            self.packet(500, {"error": "This file could not be decoded. The current model was kept."})


def serve(folder, port=8773, *, open_browser=False):
    folder = Path(folder).resolve()
    if not (folder/"index.html").is_file():
        raise ValueError("Choose a generated workspace folder containing index.html.")
    server = WorkspaceServer(("127.0.0.1", port), folder)
    print(f"Workspace: http://127.0.0.1:{server.server_port}/", flush=True)
    if open_browser:
        import webbrowser
        webbrowser.open(f"http://127.0.0.1:{server.server_port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
