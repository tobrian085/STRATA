"""Portable report; CAD names are escaped and model data cannot inject markup."""
import html
import json
from pathlib import Path


def write_report(model, result, folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "model.json").write_text(json.dumps(model, indent=2, allow_nan=False), encoding="utf-8")
    (folder / "result.json").write_text(json.dumps(result, indent=2, allow_nan=False), encoding="utf-8")
    rows = []
    for component in result["components"]:
        material = component["material"].get("name") or "Unassigned"
        absorbed = component["absorbed_solar_w"]
        rows.append(
            "<tr><td>" + html.escape(component["name"]) + "</td><td>" + html.escape(material) +
            f'</td><td>{component["surface_area_m2"]:.6g}</td>' +
            f'<td>{component["lit_projected_area_m2"]:.6g}</td>' +
            f'<td>{component["incident_solar_w"]:.6g}</td>' +
            f'<td>{"Needs surface data" if absorbed is None else f"{absorbed:.6g}"}</td></tr>'
        )
    provenance = "".join(
        "<li><strong>" + html.escape(c["name"]) + "</strong>: " +
        html.escape(str(c["surface"].get("name") or "Unassigned surface")) + " — " +
        html.escape(str(c["surface"].get("source") or "No source assigned")) + "</li>"
        for c in result["components"]
    )
    warnings = "".join("<li>" + html.escape(w) + "</li>" for w in result["warnings"])
    source = model.get("source") or {}
    if isinstance(source, dict) and source.get("type") == "synthetic":
        warnings = "<li><strong>Synthetic demonstration. Surface coefficients are illustrative assumptions, not measured hardware data.</strong></li>" + warnings
    payload = json.dumps({"model": model, "result": result}, allow_nan=False).replace("<", "\\u003c")
    page = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>STRATA · Exposure report</title>
<style>
:root{font:16px system-ui;color:#dfe9f5;background:#101923}body{max-width:1120px;margin:auto;padding:32px}
header{border-bottom:1px solid #3b5064;padding-bottom:20px}h1{font-size:32px;margin:8px 0}h2{font-size:20px}
.eyebrow{color:#66dbc4;letter-spacing:.15em;font-size:12px}p,li{line-height:1.6;color:#b6c8da}
.notice{background:#283121;border-left:4px solid #c7d77e;padding:14px 20px;margin:24px 0}
.grid{display:grid;grid-template-columns:1.4fr 1fr;gap:24px}.card{background:#182532;padding:24px;border:1px solid #304456;border-radius:12px}
canvas{width:100%;height:320px;background:#111d28;border-radius:8px;touch-action:none}
label{display:block;margin:12px 0;color:#b6c8da}input{width:65%;vertical-align:middle}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:14px;text-align:left;border-bottom:1px solid #304456}
.scroll{overflow:auto}.metric{font-size:36px;color:#66dbc4;margin:12px 0}small{color:#b6c8da}
@media(max-width:760px){body{padding:16px}.grid{grid-template-columns:1fr}}
</style>
<header><div class="eyebrow">STRATA</div><p>Spacecraft Thermal, Radiation, &amp; Attitude Testing Architecture</p><h1>Surface exposure</h1>
<p>First development milestone · static sunlight and material review</p></header>
<div class="notice"><strong>Analysis scope</strong><ul>WARNINGS</ul></div>
<div class="grid"><section class="card"><h2>Geometry and illumination</h2>
<canvas id="view" aria-label="Rotatable model colored by sampled sunlight visibility"></canvas>
<label>Rotate view <input id="yaw" type="range" min="-180" max="180" value="-35"></label>
<label>Tilt view <input id="pitch" type="range" min="5" max="85" value="40"></label>
<small>Teal: lit · amber: shadowed/back-facing · fractional shadows are averaged per triangle.
Controls rotate the camera only; analysis uses the fixed Sun direction.</small></section>
<section class="card"><h2>Incident solar power</h2><div class="metric">POWER W</div>
<p>Optical power reaching the surfaces. Electrical output and temperature are not calculated.</p>
<p id="settings"></p><p>Review material and surface assignments before interpreting absorbed power.
Unknown coefficients remain unassigned.</p></section></div>
<h2>Component review</h2><div class="scroll"><table><thead><tr><th>Component</th><th>Bulk material</th>
<th>Surface m²</th><th>Lit projected m²</th><th>Incident W</th><th>Absorbed W</th>
</tr></thead><tbody>ROWS</tbody></table></div>
<h2>Surface-property sources</h2><ul>PROVENANCE</ul>
<p>Detailed geometry, assignments, assumptions, and per-triangle visibility are saved alongside this report in model.json and result.json.</p>
<script id="data" type="application/json">PAYLOAD</script><script>
const {model,result}=JSON.parse(document.getElementById('data').textContent);
document.getElementById('settings').textContent=
  'Sun direction: ['+result.sun_direction_body.map(x=>x.toFixed(3)).join(', ')+
  '] · Irradiance: '+result.irradiance_w_m2+' W/m² · '+result.samples_per_triangle+' visibility samples per triangle.';
const canvas=document.getElementById('view'), ctx=canvas.getContext('2d');
const tris=model.components.flatMap((c,i)=>c.triangles.map((t,j)=>({v:t,lit:result.components[i].triangle_lit_fraction[j]})));
const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
for(const t of tris)for(const v of t.v)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k]);}
const center=lo.map((v,k)=>(v+hi[k])/2);
const extent=Math.max(...hi.map((v,k)=>v-lo[k]))||1;
function draw(){
 const w=canvas.clientWidth,h=320,dpr=window.devicePixelRatio||1;
 canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
 const yaw=+document.getElementById('yaw').value*Math.PI/180,pitch=+document.getElementById('pitch').value*Math.PI/180;
 function project(v){const [x,y,z]=v.map((a,k)=>(a-center[k])/extent);
  const u=x*Math.cos(yaw)-y*Math.sin(yaw),depth=x*Math.sin(yaw)+y*Math.cos(yaw);
  return [w/2+u*Math.min(w,h)*.65,h/2-(z*Math.cos(pitch)-depth*Math.sin(pitch))*Math.min(w,h)*.65,
   depth*Math.cos(pitch)+z*Math.sin(pitch)];}
 const faces=tris.map(t=>({...t,p:t.v.map(project)})).sort((a,b)=>
 a.p.reduce((s,v)=>s+v[2],0)-b.p.reduce((s,v)=>s+v[2],0));
 for(const t of faces){ctx.beginPath();t.p.forEach((v,i)=>i?ctx.lineTo(v[0],v[1]):ctx.moveTo(v[0],v[1]));ctx.closePath();
 ctx.fillStyle='rgb('+Math.round(216-145*t.lit)+','+Math.round(157+51*t.lit)+','+Math.round(79+108*t.lit)+')';
 ctx.fill();ctx.strokeStyle='#182532';ctx.stroke();}
}
document.querySelectorAll('input').forEach(el=>el.addEventListener('input',draw));
window.addEventListener('resize',draw);draw();
</script></html>"""
    # Substitute user-provided strings only once; never rescan inserted content.
    import re
    substitutions = {
        "WARNINGS": warnings, "POWER": f'{result["total_incident_solar_w"]:.6g}',
        "ROWS": "".join(rows), "PAYLOAD": payload,
        "PROVENANCE": provenance,
    }
    page = re.sub(r"\b(WARNINGS|POWER|ROWS|PAYLOAD|PROVENANCE)\b",
                  lambda match: substitutions[match[0]], page)
    path = folder / "report.html"
    path.write_text(page, encoding="utf-8")
    return path
