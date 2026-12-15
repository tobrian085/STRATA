"""Package the offline setup application with independent embedded viewports."""
import json
import html
import sys
from hashlib import sha256
from pathlib import Path

from .import_report import write_import_report
from .orbit import DEFAULT_ORBIT, circular_orbit
from .sun import DEFAULT_SCENE, solar_scene

UI_ASSETS = ("theme.js", "theme.css", "orbit_math.js", "workspace.css", "mesh_render.js", "geometry_view.js",
             "scene_math.js", "scene_view.js", "j2_math.js", "time_math.js", "solar_math.js", "options_menu.js",
             "windows.js", "file_io.js", "scene_camera.js", "eclipse_math.js", "eclipse_view.js", "period_math.js", "period_view.js", "thermal_math.js", "thermal_worker.js", "thermal_mesh_view.js",
             "sun_response.js", "sun_response_view.js", "sun_response_worker.js", "material_library.js", "thermal_picker.js", "thermal_ui.js", "playback_setup.js", "playback.css")


def write_workspace(model, inspection, preview, folder):
    folder = Path(folder)
    if (folder / "index.html").exists() or (folder / "geometry").exists():
        raise ValueError("Workspace output already exists; choose a new folder.")
    folder.mkdir(parents=True, exist_ok=True)
    if model is not None:
        write_import_report(model, inspection, preview, folder / "geometry", simulation_href="../index.html")
    _write_ui(model, inspection, folder)
    (folder / "example-orbit.json").write_text(json.dumps(circular_orbit(DEFAULT_ORBIT), indent=2), encoding="utf-8")
    return folder / "index.html"


def _write_ui(model, inspection, folder):
    assets = Path(__file__).parent / "ui"
    boot = {
        "model": model, "inspection": inspection,
        "initial_setup": circular_orbit({**DEFAULT_ORBIT, "j2": True}),
        "initial_scene": {**DEFAULT_SCENE, "sun_mode": "date"},
    }
    if model is not None:
        boot.update({
            "model_name": inspection["source_file"],
            "model_sha256": inspection["source_sha256"],
            "triangles": inspection["mesh"]["triangles"],
            "geometry": {
                "groups": [{"id": c["id"], "name": c["name"], "triangle_count": len(c["triangles"]),
                            "color_rgb": (c.get("appearance") or {}).get("color_rgb")}
                           for c in model["components"]],
                "dimensions_mm": inspection["mesh"]["dimensions_mm"],
            },
        })
    template = (assets / "playback_setup.html").read_text(encoding="utf-8")
    boot["thermal_worker_revision"] = sha256(b"".join((assets / name).read_bytes() for name in UI_ASSETS)).hexdigest()[:12]
    # Keep browser refreshes from mixing assets from different builds.
    for name in UI_ASSETS:
        version = sha256((assets / name).read_bytes()).hexdigest()[:12]
        template = template.replace(f'"{name}"', f'"{name}?v={version}"')
    payload = json.dumps(boot, allow_nan=False).replace("<", "\\u003c")
    legend = '<p class="subtle">Import a CAD model to see its components.</p>' if model is None else ""
    if model is not None and len(model["components"]) > 1:
        rows = []
        for c in model["components"]:
            rgb = (c.get("appearance") or {}).get("color_rgb")
            color = "rgb("+",".join(str(round(x*255)) for x in rgb)+")" if rgb is not None else "var(--muted)"
            label = html.escape(c["name"]) + (" · color unresolved" if rgb is None else "")
            rows.append(f'<li><span class="component-swatch" style="background:{color}"></span>{label}</li>')
        legend = '<details class="component-legend" open><summary>'+str(len(rows))+' components · saved CAD colors</summary><ul>'+"".join(rows)+'</ul></details>'
    (folder / "index.html").write_text(template.replace("COMPONENT_LEGEND", legend).replace("BOOTSTRAP_JSON", payload), encoding="utf-8")
    for name in UI_ASSETS:
        # Preserve bytes so Windows newline conversion cannot change a versioned asset.
        (folder / name).write_bytes((assets / name).read_bytes())
    validation = Path(__file__).parent / "validation"
    if validation.exists():
        import shutil
        shutil.copytree(validation, folder / "validation", dirs_exist_ok=True)
    project_root = Path(__file__).resolve().parent.parent
    launcher = (f'@echo off\ntitle STRATA\ncd /d "{project_root}"\n'
                'echo Keep this window open while using the workspace.\n'
                f'"{sys.executable}" -m strata serve --workspace "%~dp0." --port 0 --open-browser\n'
                'if errorlevel 1 pause\n')
    for name in ("Start-STRATA.cmd", "Start-Workspace.cmd"):
        (folder/name).write_text(launcher, encoding="utf-8")
    metadata = {"format_version": 1, "variant": "orbit-playback", "embedded_model": model is not None}
    (folder / "workspace.json").write_text(json.dumps(metadata), encoding="utf-8")
    example = folder / "example-scene.json"
    if not example.exists():
        setup = {**circular_orbit(DEFAULT_ORBIT), "scene": DEFAULT_SCENE,
                 "illumination": solar_scene(DEFAULT_ORBIT, DEFAULT_SCENE)}
        if inspection is not None:
            setup["model_reference"] = {"name": inspection["source_file"], "sha256": inspection["source_sha256"]}
        example.write_text(json.dumps(setup, indent=2, allow_nan=False), encoding="utf-8")


def refresh_workspace(folder):
    """Refresh generated UI only, preserving saved model, reports and setup files."""
    folder = Path(folder)
    manifest = folder / "workspace.json"
    metadata = json.loads(manifest.read_text(encoding="utf-8")) if manifest.is_file() else {}
    model = inspection = None
    if metadata.get("embedded_model") is not False:
        model = json.loads((folder / "geometry" / "model.json").read_text(encoding="utf-8"))
        inspection = json.loads((folder / "geometry" / "import.json").read_text(encoding="utf-8"))
        if model["source"]["sha256"] != inspection["source_sha256"]:
            raise ValueError("Workspace model and inspection do not match.")
    _write_ui(model, inspection, folder)
    return folder / "index.html"
