"""Build the Windows x64 portable folder and an optional distributable ZIP."""
import argparse
from importlib import metadata
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from spacecad.workspace import UI_ASSETS, write_workspace

RUNTIME_LICENSES = (
    "bottle", "cffi", "clr_loader", "packaging", "proxy_tools", "pycparser",
    "pyinstaller", "pythonnet", "pywebview", "setuptools", "typing_extensions",
)
START_HERE = """STRATA portable desktop app (Windows x64)

Extract the full ZIP to a folder. Open STRATA.exe inside it and keep the
_internal folder alongside it. Python is bundled. STRATA uses the Microsoft
Edge WebView2 Runtime supplied by Windows. If it is missing, install it from
https://developer.microsoft.com/microsoft-edge/webview2/ and reopen STRATA.

Use Import CAD to open a supported SolidWorks file or a saved STRATA project.
Use File > Export project to save your work. Closing the STRATA window shuts
down its local CAD import service. Preferences and a startup log are stored
in the STRATA folder under your Windows Local AppData directory.
"""


def copy_notices(bundle):
    licenses = bundle / "licenses"
    licenses.mkdir()
    shutil.copyfile(Path(sys.base_prefix) / "LICENSE.txt", licenses / "Python.txt")
    shutil.copyfile(ROOT / "THIRD_PARTY_NOTICES.md", licenses / "STRATA-third-party.md")
    shutil.copyfile(ROOT / "spacecad/_vendor/sldprt/LICENSE", licenses / "sldprt-export.txt")
    shutil.copyfile(ROOT / "spacecad/GMAT-DATA-LICENSE.txt", licenses / "GMAT-data.txt")
    for notice in (ROOT / "tools/desktop-licenses").glob("WebView2-*.txt"):
        shutil.copyfile(notice, licenses / notice.name)
    for name in RUNTIME_LICENSES:
        installed = metadata.distribution(name)
        package = licenses / name
        package.mkdir()
        for file in installed.files or ():
            if file.name.upper().startswith(("LICENSE", "COPYING", "NOTICE")):
                source = installed.locate_file(file)
                if source.is_file():
                    shutil.copyfile(source, package / file.name)
        if not any(package.iterdir()):
            (package / "METADATA.txt").write_text(installed.read_text("METADATA"), encoding="utf-8")


def build(output, zip_release):
    if sys.platform != "win32" or platform.machine().upper() != "AMD64" or sys.maxsize <= 2**32:
        raise ValueError("Build the portable app using native 64-bit Python on Windows x64.")
    output = output.resolve()
    archive_name = output.with_name(output.name + "-win-x64")
    if output.exists() or (zip_release and Path(str(archive_name) + ".zip").exists()):
        raise FileExistsError("Choose a new output folder to avoid replacing an existing build.")
    output.parent.mkdir(parents=True, exist_ok=True)
    working = ROOT / "work"
    working.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="portable-", dir=working) as temp:
        stage = Path(temp)
        generated = stage / "workspace"
        write_workspace(None, None, None, generated)
        command = [
            sys.executable, "-m", "PyInstaller", "--name", "STRATA", "--onedir", "--windowed", "--noupx",
            "--paths", str(ROOT), "--hidden-import", "webview.platforms.winforms",
            "--hidden-import", "webview.platforms.edgechromium",
            "--distpath", str(stage / "dist"), "--workpath", str(stage / "build"), "--specpath", str(stage),
        ]
        for filename in ("index.html", *UI_ASSETS):
            command.extend(("--add-data", f"{generated / filename};workspace"))
        command.extend(("--add-data", f"{generated / 'validation'};workspace/validation"))
        command.append(str(ROOT / "strata/desktop.py"))
        subprocess.run(command, cwd=ROOT, check=True)

        bundle = stage / "dist" / "STRATA"
        (bundle / "START-HERE.txt").write_text(START_HERE, encoding="utf-8")
        copy_notices(bundle)
        # A same-volume move would retain the private permissions of TemporaryDirectory.
        # Copy to a sibling folder so the portable app inherits the destination permissions.
        published = output.with_name(f".{output.name}-{uuid4().hex}")
        try:
            shutil.copytree(bundle, published)
            published.rename(output)
        finally:
            if published.exists():
                shutil.rmtree(published)
    if zip_release:
        archive = shutil.make_archive(str(archive_name), "zip", output.parent, output.name)
        print(f"Portable ZIP: {archive}")
    print(f"Application: {output / 'STRATA.exe'}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "outputs" / "desktop" / "STRATA-portable")
    parser.add_argument("--zip", action="store_true", help="Also create a ZIP of the portable folder")
    args = parser.parse_args()
    build(args.output, args.zip)


if __name__ == "__main__":
    main()
