"""Offline native-import review: geometry, source metadata and limitations."""
import base64
import html
import json
from pathlib import Path
import re


def write_import_report(model, inspection, preview, folder, simulation_href=None):
    folder = Path(folder)
    targets = ["model.json", "import.json", "report.html", "preview.png"]
    if any((folder / name).exists() for name in targets):
        raise ValueError("Import output already exists; choose a new output folder.")
    folder.mkdir(parents=True, exist_ok=True)
    quality = inspection["mesh"]
    esc = lambda value: html.escape(str(value))
    materials = inspection["materials"]
    material_html = "".join(
        '<article class="material"><h3>' + esc(m["name"]) + '</h3><p>' +
        esc(m.get("database") or "No database name") +
        ' · ' + esc(m["source"]) + '</p><details><summary>Embedded physical-property values</summary>' +
        '<p>Values are shown as stored. Units and applicability need review before use.</p><table>' +
        "".join("<tr><td>" + esc(p.get("label") or p["code"]) + "</td><td>" +
                esc(p["value_as_stored"]) + "</td></tr>" for p in m["properties"]) +
        "</table></details></article>" for m in materials
    ) or "<p>No supported material record found.</p>"
    assignments = "".join("<li>" + esc(a["configuration"]) + ": " +
                          esc(a["material_reference"]) + "</li>"
                          for a in inspection["material_assignments"])
    warnings = "".join("<li>" + esc(w) + "</li>" for w in inspection["warnings"])
    preview_html = '<p>No supported saved preview found.</p>'
    if preview:
        image = base64.b64encode(preview).decode("ascii")
        preview_html = '<img alt="Preview stored by SolidWorks in the source file" src="data:image/png;base64,' + image + '">'
    payload = json.dumps(model, allow_nan=False, separators=(",", ":")).replace("<", "\\u003c")
    page = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Native CAD import · STRATA</title><style>
:root{font:16px system-ui;color:#e5edf6;background:#0e1721}*{box-sizing:border-box}
body{max-width:1220px;padding:32px;margin:auto}header{padding-bottom:20px;border-bottom:1px solid #304457}
.eyebrow{font-size:12px;letter-spacing:.15em;color:#76d5ca}h1{font-size:32px;margin:12px 0}
h2{font-size:21px;margin-top:0}h3{font-size:18px}p,li,small{color:#b6c8d9;line-height:1.6}
.status{color:#76d5ca}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin:24px 0}
.card{border:1px solid #304457;border-radius:12px;background:#172432;padding:22px}
.metric{font-size:26px;color:#f0f7ff;margin:8px 0}.grid{display:grid;grid-template-columns:1.6fr 1fr;gap:20px;margin-bottom:20px}
canvas{width:100%;height:360px;background:#101c29;border-radius:8px}
label{display:block;font-size:14px;color:#b6c8d9;margin-top:12px}input[type=range]{width:65%;vertical-align:middle}
.preview{background:#e9eef3;text-align:center;border-radius:8px;padding:12px;min-height:140px}
.preview img{max-width:100%;max-height:180px}.preview p{color:#304457}
table{border-collapse:collapse;width:100%;font-size:14px}td{border-bottom:1px solid #304457;padding:10px 0}
td:last-child{text-align:right}.notice{margin:24px 0;padding:18px 22px;border-left:3px solid #d3b879;background:#28291e}
.notice ul{margin-bottom:0}details{margin-top:18px}summary{cursor:pointer;color:#76d5ca}
.material p,li{overflow-wrap:anywhere}.foot{font-size:13px}a{color:#76d5ca}
@media(max-width:820px){body{padding:16px}.grid,.metrics{grid-template-columns:1fr}h1{font-size:26px}}
</style>
<header><div class="eyebrow">STRATA</div><p>Spacecraft Thermal, Radiation, &amp; Attitude Testing Architecture</p><h1>NATIVE_FILE</h1>
<p class="status">Native CAD read locally · SolidWorks not required</p>
<p>Saved display geometry and embedded metadata. Independent CAD comparison is pending.</p>SIMULATION_LINK</header>
<div class="metrics"><div class="card"><small>Decoded mesh</small><div class="metric">TRIANGLES triangles</div><small>VERTICES welded vertices</small></div>
<div class="card"><small>Axis-aligned dimensions</small><div class="metric">DIMENSIONS</div><small>mm · converted from saved meter coordinates</small></div>
<div class="card"><small>Container integrity</small><div class="metric">BLOCKS / BLOCKS verified</div><small>Stored CRC checksums, including empty streams</small></div></div>
<div class="grid"><section class="card"><h2>Decoded geometry</h2><canvas id="view" aria-label="Rotatable decoded part geometry"></canvas>
<label>Rotate <input type="range" id="yaw" min="-180" max="180" value="-35"></label>
<label>Tilt <input type="range" id="pitch" min="-85" max="85" value="25"></label>
<label>Zoom <input type="range" id="zoom" min="50" max="200" value="100"></label>
<label><input type="checkbox" id="wire"> Show triangle edges</label>
<small>Camera controls only. Surface shading indicates shape; it is not an exposure result.</small></section>
<aside class="card"><h2>Saved CAD preview</h2><div class="preview">PREVIEW</div>
<p>Image embedded in the original file, shown for visual comparison with the decoded mesh.</p>
<h3>Mesh checks</h3><table>
<tr><td>Boundary edges</td><td>BOUNDARY</td></tr><tr><td>Nonmanifold edges</td><td>NONMANIFOLD</td></tr>
<tr><td>Inconsistent winding edges</td><td>WINDING</td></tr><tr><td>Duplicate faces</td><td>DUPLICATES</td></tr>
<tr><td>Connected shells</td><td>SHELLS</td></tr><tr><td>Mesh surface area</td><td>AREA m²</td></tr></table></aside></div>
<section class="card"><h2>Embedded material records</h2>MATERIALS
<h3>Configuration assignments</h3><ul>ASSIGNMENTS</ul>
<p>These records identify the source part's configured material. Body overrides and face coatings are not mapped to the merged display mesh.</p></section>
<div class="notice"><h2>Current import limits</h2><ul>WARNINGS</ul></div>
<p class="foot">Native reader uses MIT-licensed <a href="https://github.com/XRTC5/sldprt-export">sldprt-export</a>.
Model geometry and metadata remain local. Raw decoded model and import details are in model.json and import.json alongside this report.</p>
<script type="application/json" id="data">PAYLOAD</script><script>
const model=JSON.parse(document.getElementById('data').textContent);
const triangles=model.components.flatMap(c=>c.triangles);
const triangleColors=model.components.flatMap(c=>c.triangles.map(()=>c.appearance?.color_rgb||[.75,.75,.75]));
const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
for(const t of triangles)for(const v of t)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k]);}
const center=lo.map((v,k)=>(v+hi[k])/2),extent=Math.max(...hi.map((v,k)=>v-lo[k]))||1;
const canvas=document.getElementById('view'),ctx=canvas.getContext('2d');
function draw(){
const w=canvas.clientWidth,h=360,dpr=window.devicePixelRatio||1;
canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);
const yaw=+document.getElementById('yaw').value*Math.PI/180,pitch=+document.getElementById('pitch').value*Math.PI/180;
const scale=Math.min(w,h)*.8*(+document.getElementById('zoom').value/100);
const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
function rotate(v){const x=(v[0]-center[0])/extent,y=(v[1]-center[1])/extent,z=(v[2]-center[2])/extent;
return [x*cy-y*sy,z*cp-(x*sy+y*cy)*sp,(x*sy+y*cy)*cp+z*sp];}
const faces=triangles.map((t,i)=>({points:t.map(rotate),color:triangleColors[i]})).sort((a,b)=>a.points.reduce((s,v)=>s+v[2],0)-b.points.reduce((s,v)=>s+v[2],0));
for(const face of faces){const t=face.points,u=t[1].map((v,k)=>v-t[0][k]),v=t[2].map((v,k)=>v-t[0][k]);
const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n)||1;
const light=.3+.7*Math.abs((n[0]*.3+n[1]*.4+n[2]*.866)/len);
ctx.beginPath();t.forEach((p,i)=>i?ctx.lineTo(w/2+p[0]*scale,h/2-p[1]*scale):ctx.moveTo(w/2+p[0]*scale,h/2-p[1]*scale));ctx.closePath();
ctx.fillStyle='rgb('+face.color.map(x=>Math.round(255*x*light)).join(',')+')';ctx.fill();
if(document.getElementById('wire').checked){ctx.strokeStyle='#142a3c';ctx.lineWidth=.5;ctx.stroke();}}
}
document.querySelectorAll('input').forEach(i=>i.addEventListener('input',draw));
window.addEventListener('resize',draw);draw();
</script></html>"""
    replacements = {
        "NATIVE_FILE": esc(inspection["source_file"]),
        "TRIANGLES": str(quality["triangles"]), "VERTICES": str(quality["vertices"]),
        "DIMENSIONS": " × ".join(f"{x:.2f}" for x in quality["dimensions_mm"]),
        "BLOCKS": str(len(inspection["streams"])), "PREVIEW": preview_html,
        "BOUNDARY": str(quality["boundary_edges"]), "NONMANIFOLD": str(quality["nonmanifold_edges"]),
        "WINDING": str(quality["inconsistent_winding_edges"]), "DUPLICATES": str(quality["duplicate_faces"]),
        "SHELLS": str(quality["connected_shells"]), "AREA": f'{quality["surface_area_m2"]:.7g}',
        "MATERIALS": material_html, "ASSIGNMENTS": assignments, "WARNINGS": warnings, "PAYLOAD": payload,
        "SIMULATION_LINK": ('<p><a href="' + esc(simulation_href) +
                            '" target="_blank" rel="noopener">Open orbit setup in a separate window</a></p>')
                            if simulation_href else "",
    }
    page = re.sub(r"\b(" + "|".join(replacements) + r")\b", lambda m: replacements[m[0]], page)
    (folder / "model.json").write_text(json.dumps(model, indent=2, allow_nan=False), encoding="utf-8")
    (folder / "import.json").write_text(json.dumps(inspection, indent=2, allow_nan=False), encoding="utf-8")
    if preview:
        (folder / "preview.png").write_bytes(preview)
    report = folder / "report.html"
    report.write_text(page, encoding="utf-8")
    return report
