"""Windows desktop window for STRATA's local workspace."""
from contextlib import contextmanager, redirect_stderr, redirect_stdout
import ctypes
import errno
import os
from pathlib import Path
import sys
import threading
import traceback

from spacecad.branding import NAME
from spacecad.server import WorkspaceServer

DEFAULT_PORT = 46321
RUNTIME_CLIENT = r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"


def webview2_available():
    """Check both supported registration locations for the installed Windows runtime."""
    import winreg

    for hive, view in (
        (winreg.HKEY_CURRENT_USER, 0),
        (winreg.HKEY_LOCAL_MACHINE, winreg.KEY_WOW64_32KEY),
    ):
        try:
            with winreg.OpenKey(hive, RUNTIME_CLIENT, access=winreg.KEY_READ | view) as key:
                version, _ = winreg.QueryValueEx(key, "pv")
            if any(int(part) > 0 for part in str(version).split(".")):
                return True
        except (OSError, ValueError):
            continue
    return False


@contextmanager
def local_workspace(folder, port):
    """Keep the importer alive while the desktop window needs it."""
    if not (folder / "index.html").is_file():
        raise FileNotFoundError("Extract the full STRATA folder before opening STRATA.exe.")
    try:
        server = WorkspaceServer(("127.0.0.1", port), folder)
    except OSError as error:
        if error.errno in (errno.EADDRINUSE, 10048) or getattr(error, "winerror", None) == 10048:
            raise RuntimeError("STRATA's local port is in use. Close the other STRATA window and try again.") from error
        raise
    with server:
        thread = threading.Thread(target=server.serve_forever, name="strata-importer", daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/?desktop=1"
        finally:
            server.shutdown()
            thread.join()


def open_window(workspace, profile, port):
    import webview

    if not webview2_available():
        raise RuntimeError("Install the Microsoft Edge WebView2 Runtime, then reopen STRATA.")
    with local_workspace(workspace, port) as url:
        print(f"STRATA workspace: {url}", flush=True)
        webview.settings["ALLOW_DOWNLOADS"] = True
        webview.settings["ALLOW_FILE_URLS"] = False
        window = webview.create_window(NAME, url, width=1440, height=960, min_size=(640, 520))
        ready_or_closed = threading.Event()
        timed_out = threading.Event()
        window.events.loaded += ready_or_closed.set
        window.events.closed += ready_or_closed.set

        def watch_startup():
            if not ready_or_closed.wait(45):
                timed_out.set()
                window.destroy()

        webview.start(watch_startup, gui="edgechromium", private_mode=False, storage_path=str(profile / "WebView2"))
        if timed_out.is_set():
            raise RuntimeError("STRATA's window could not load. Check the Microsoft Edge WebView2 Runtime and reopen STRATA.")


def main():
    if sys.platform != "win32":
        print("The STRATA portable desktop build is for Windows.", file=sys.stderr)
        return 1
    workspace = Path(sys._MEIPASS) / "workspace" if getattr(sys, "frozen", False) else (
        Path(__file__).resolve().parent.parent / "outputs" / "strata-workspace"
    )
    profile = Path(os.environ.get("STRATA_DESKTOP_PROFILE") or Path(os.environ["LOCALAPPDATA"]) / NAME)
    try:
        profile.mkdir(parents=True, exist_ok=True)
        with (profile / "desktop.log").open("a", encoding="utf-8", buffering=1) as log:
            with redirect_stdout(log), redirect_stderr(log):
                try:
                    port = int(os.environ.get("STRATA_DESKTOP_PORT", DEFAULT_PORT))
                    open_window(workspace, profile, port)
                except Exception:
                    traceback.print_exc()
                    raise
    except Exception as error:
        ctypes.windll.user32.MessageBoxW(None, f"{error}\n\nSTRATA log: {profile / 'desktop.log'}", NAME, 0x10)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
