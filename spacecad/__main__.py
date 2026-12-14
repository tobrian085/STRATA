import argparse
import json
import sys
from pathlib import Path

from .core import analyze
from .demo import make_demo
from .report import write_report
from .branding import NAME, FULL_NAME


def main():
    parser = argparse.ArgumentParser(prog="strata", description=f"{NAME} — {FULL_NAME}")
    commands = parser.add_subparsers(dest="command", required=True)
    importer = commands.add_parser("import-sldprt", help="Read saved SolidWorks geometry and metadata locally")
    importer.add_argument("model", type=Path)
    importer.add_argument("--output", type=Path, default=Path("work/native-import"))
    cad_importer = commands.add_parser("import-cad", help="Read native SolidWorks part or supported assembly display geometry")
    cad_importer.add_argument("model", type=Path)
    cad_importer.add_argument("--output", type=Path, default=Path("work/native-import"))
    workspace = commands.add_parser("workspace", help="Create the integrated CAD and scene workspace")
    workspace.add_argument("model", type=Path, nargs="?", help="Optional SolidWorks part or assembly to open at startup")
    workspace.add_argument("--output", type=Path, default=Path("work/application"))
    workspace.add_argument("--time", action="store_true", help=argparse.SUPPRESS)  # Compatibility with earlier commands.
    server = commands.add_parser("serve", help="Open the local workspace with native CAD file import")
    server.add_argument("--workspace", type=Path, required=True)
    server.add_argument("--port", type=int, default=8773)
    server.add_argument("--open-browser", action="store_true", help="Open the workspace after starting the local service")
    for name in ("demo", "analyze"):
        command = commands.add_parser(name)
        if name == "analyze":
            command.add_argument("model", type=Path)
            command.add_argument("--scene", type=Path, help="Use Sun/part settings from a saved workspace JSON")
        command.add_argument("--sun", nargs=3, type=float, default=(0, 0, 1), metavar=("X", "Y", "Z"))
        command.add_argument("--irradiance", type=float, default=1361.0)
        command.add_argument("--samples", type=int, default=6, help="n² samples per triangle; n=1..64")
        command.add_argument("--output", type=Path, default=Path("work/report"))
    args = parser.parse_args()
    try:
        if args.command == "serve":
            from .server import serve
            if args.open_browser:
                serve(args.workspace, args.port, open_browser=True)
            else:
                serve(args.workspace, args.port)
            return 0
        if args.command == "workspace":
            from .workspace import write_workspace
            model = inspection = preview = None
            if args.model is not None:
                from .native import import_solidworks
                model, inspection, preview = import_solidworks(args.model)
            entry = write_workspace(model, inspection, preview, args.output)
            print(f"Application: {entry.resolve()}")
            return 0
        if args.command in ("import-sldprt", "import-cad"):
            from .native import import_solidworks
            from .import_report import write_import_report
            model, inspection, preview = import_solidworks(args.model)
            report = write_import_report(model, inspection, preview, args.output)
            print(f"Native import: {inspection['mesh']['triangles']} triangles; {len(inspection['streams'])} verified blocks")
            print(f"Report: {report.resolve()}")
            return 0
        if args.command == "demo":
            model = make_demo()
        elif args.model.suffix.lower() in (".sldprt", ".sldasm"):
            from .native import import_solidworks
            model, _, _ = import_solidworks(args.model)
        else:
            model = json.loads(args.model.read_text(encoding="utf-8-sig"))
        if args.command == "analyze" and args.scene:
            from .sun import analyze_scene, validate_scene_interval
            setup = json.loads(args.scene.read_text(encoding="utf-8-sig"))
            if setup.get("kind") != "circular-earth-orbit" or setup.get("reference_frame") != "J2000-equatorial":
                raise ValueError("Unsupported scene setup kind or reference frame.")
            if setup.get("schema_version") != 1 or "scene" not in setup:
                raise ValueError("Scene analysis needs a version 1 workspace setup with Sun/part settings.")
            elapsed = 0.0
            duration = 0.0
            if "playback" in setup:
                from .dynamics import validate_playback
                playback = validate_playback(setup["playback"], setup["orbit"])
                elapsed, duration = playback["elapsed_s"], playback["duration_s"]
            validate_scene_interval(setup["orbit"], setup["scene"], duration)
            if setup.get("end_date_utc") is not None or setup.get("timeline_span") == "end-date":
                from .dynamics import validate_end_date
                window = validate_end_date(setup["orbit"], setup.get("end_date_utc"))
                if setup.get("timeline_span") != "end-date" or abs(window["duration_s"]-duration) > 1e-6:
                    raise ValueError("Saved end date does not match the playback span.")
            result = analyze_scene(model, setup["orbit"], setup["scene"], args.samples, elapsed_s=elapsed)
        else:
            result = analyze(model, args.sun, args.irradiance, args.samples)
        if args.command == "analyze" and args.model.resolve() == (args.output / "model.json").resolve():
            raise ValueError("Choose an output folder that does not contain the input model.json.")
        report = write_report(model, result, args.output)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as error:
        print(f"Cannot analyze: {error}", file=sys.stderr)
        return 2
    print(f"Report: {report.resolve()}")
    print(f"Incident solar power: {result['total_incident_solar_w']:.6g} W")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
