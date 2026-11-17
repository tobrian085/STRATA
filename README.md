# Deep-Space-CAD
# Deep Space and Orbit Analysis Tool
An open source tool for testing feasibility of CAD files and Assemblies in deep space, or simply in orbit

Space-environment analysis for imported CAD parts and assemblies. CubeSats are one use case; the model may represent a bracket, panel, instrument housing, or another exposed component.

## Current milestone

Working: a Python analysis core with no package installation required, a sample two-panel model, material review, sampled self-shadowing for one Sun direction, and an HTML report.

Native part import now works without SolidWorks for the supported modern chunk container and saved display-mesh layout. The importer verifies block checksums, reads triangle strips in meters, checks mesh topology, extracts the saved preview, and reads embedded material/configuration XML. It uses a pinned, MIT-licensed reader with bounded decoding; see THIRD_PARTY_NOTICES.md.

Tested on Rocket (Model 1).SLDPRT: 748 triangles, 368 welded vertices, one closed shell, 40 verified blocks, and an embedded Titanium Ti-8Mn, Annealed material record assigned to the Default configuration. This file's saved preview depicts a bracket-shaped part.

Native assembly import now reads Piston.SLDASM: four placed components, 16,496 triangles, 200 face tables and 43 verified blocks. Saved appearances are blue Clamp, red Piston Head, yellow Piston Pin and green Piston Rod. The pin can be occluded by the head in the assembled view. Component transforms are applied in meters; normals are smoothed within components only. CAD colors are display properties and do not assign thermal or optical coefficients.

    python -m spacecad workspace "CAD Files FOR DEVELOPMENT ONLY/Piston.SLDASM" --output work/piston-app
    python -m spacecad import-cad "CAD Files FOR DEVELOPMENT ONLY/Piston.SLDASM" --output work/piston-import

Import limits: exact B-rep surfaces and editable features are not reconstructed. Assembly support covers the observed complete, visible flat-assembly cache profile and a single saved display state. Nested, flexible, virtual, hidden, suppressed, stale, simplified or assembly-feature profiles are rejected. Solid component overrides and a conservative validated single-body appearance profile are supported; unresolved color mapping stays gray with a warning. Textures and general face/body appearance mapping remain pending. No historical external reference paths are opened. Independent dimensional/material comparison in SolidWorks remains pending.

The application includes circular two-body time propagation and approximate date-based Sun positioning. Pending: higher-fidelity orbits/ephemerides, finite-disc eclipses, attitude histories, response maps, sweeps, solar-cell power, broader assembly profiles, thermal response, and other environment modules. No GMAT or published-hardware comparisons have been run.

## Run the demo

Requires Python 3.11 or newer. The Python standard library and vendored reader are sufficient; no pip installation is needed.

    python -m spacecad demo --output work/demo

Open work/demo/report.html. The synthetic example is a 1 m² plate with an opaque 0.25 m² blocker in front of it. Its illustrative surface properties are explicitly labeled; they are not material recommendations.

    python -m unittest discover -s tests -v

From Codex on this machine you can also use:

    .\Start-Demo.ps1

That launcher locates Python, including the bundled Codex runtime, and opens the report. Windows script policy may prevent PowerShell launchers from running; use the Python commands through Codex in that case. This project does not change system execution policy.

## Orbit setup application

Create the application workspace from a supported native part:

    python -m spacecad workspace "CAD Files FOR DEVELOPMENT ONLY/Rocket (Model 1).SLDPRT" --output work/application

Open work/application/index.html. No server or network connection is required. Decoded CAD geometry is embedded beside the orbit preview in the same workspace. Its camera has rotate, tilt, zoom, drag, wireframe and reset controls, independent of orbital settings and physical attitude. Use Full geometry report for the optional detailed import report.

Decoded geometry is an inspection-only preview with neutral studio lighting. Sun position, Earth shadow, elapsed time and invalid simulation inputs cannot change its lighting, camera or opacity. It redraws for inspection controls or viewport resizing, rather than each simulation frame. The viewer has no simulation-lighting input, and camera edits never alter simulation state or the analysis mesh.

At narrower window sizes the panels stack vertically. The embedded viewer uses the decoded native triangles; the Earth-centered preview continues to use a location marker at planetary scale.

Set altitude in km, inclination and RAAN in degrees, start UTC and starting argument of latitude under Options → Orbit & part. The example is 500 km at 51.6 degrees. The preview shows a spherical Earth and reference orbit, with a part marker that moves during playback. Current state, period and speed are available under Simulation readings in the Earth-centered J2000-equatorial inertial frame.

Save scene setup downloads JSON with the orbit inputs, manual Sun/part locations, derived state, illumination and model reference. Load setup validates inputs and recomputes derived values rather than trusting saved results. Legacy orbit-only files load with the default manual Sun scenario and an explicit message. The example-orbit.json and example-scene.json files provide starting points. Settings are not automatically persisted; save them before closing or reloading.

Every workspace includes time playback, the Options drawer and date-based/manual Sun modes. The older static app has been retired. Existing saved setups remain loadable. Attitude histories and finite-disc eclipses are pending. The epoch labels the initial state and does not move a manual Sun. For equatorial orbits, RAAN is a reference convention because the ascending node is undefined.

## Time playback

Create the application in a new output folder:

    python -m spacecad workspace "CAD Files FOR DEVELOPMENT ONLY/Rocket (Model 1).SLDPRT" --output work/playback

Open work/playback/index.html locally. Play/pause, reset, replay, the timeline and exact elapsed-seconds entry control motion. Speed ranges from 0.1 to 10,000 times real time; run length is limited to 366 days and valid calendar years 1..9999. Use one orbit chooses the reference period. Runs stop at the endpoint. The starting-position slider changes the epoch state; the timeline inspects the evolving state without changing that starting angle.

The main page uses a compact engineering layout: top file toolbar and active-model strip, left Model & setup dock, two central geometry/environment views, bottom playback/timeline and status bar. Options toggles the dock. On smaller screens it opens a left modal drawer with keyboard focus containment, Escape/backdrop dismissal and focus return. Simulation, readings, assumptions and appearance remain grouped in collapsible sections. Save/load/model report are in the top toolbar. Opening or closing the panel preserves camera and simulation time.

Options → Results & display → Appearance offers System, Light and Dark with a monochrome interface, blue Earth, warm yellow/orange Sun and preserved native CAD colors. Unassigned geometry stays gray. System follows the device appearance and responds to changes. The selection is remembered on the current device/browser when storage is available. Switching themes preserves the inspection camera and simulation state.

Geometry navigation is direct: left-drag rotates freely through all angles; middle-drag or Shift-drag pans; wheel zooms. Double-click or Fit / reset restores the camera. Arrow keys rotate, +/- zoom and Home resets. Edges is beside the viewport. There are no geometry rotation/zoom sliders or tilt stops. Neutral inspection lighting and CAD data remain independent of the simulation.

The timeline uses a fixed integer display range, mapped into the clock's exact elapsed seconds. This avoids browser rounding beyond fractional run durations at the endpoint. Scrubbing pauses playback without rewriting the range control's native drag state. Resetting after either a dragged endpoint or automatic completion leaves the slider immediately usable. The elapsed-seconds field remains available for precise entry; timeline resolution is one millionth of the run duration.

Requested date ranges up to 24 hours use one complete orbit, including when the part starts at a nonzero angle. Altitude changes recalculate its full period. Requested ranges longer than 24 hours keep their complete duration across scene edits. The timeline displays its actual span. Use one orbit restores automatic period following, even for high orbits with periods longer than a day. Saved setups include timeline_span (orbit or date-range). Legacy short runs are adjusted with a visible message; elapsed time is kept when it fits the new span. Requested hours stay exactly as entered while typing and across scene edits; the resulting timeline span is shown separately. Saved setups retain requested_range_hours as well as the actual playback duration and span mode. Source setup files are not rewritten.

The separate annual context window shows Earth relative to the Sun in the orbital plane, projected north, current Earth–Sun distance, solar latitude and which hemisphere tilts toward the Sun. It updates from simulation UTC during playback and scrubbing. Manual Sun mode is identified as hypothetical and does not claim a seasonal date. The reference circle, body sizes and projected north indicator are schematic. The local Earth disc now shows its illuminated hemisphere from the same three-dimensional Sun vector; exposure/eclipse calculations retain the existing center-ray model. The view uses fixed J2000 axes and the existing approximate ephemeris, not a new precision seasonal model. References: [JPL approximate elements](https://ssd.jpl.nasa.gov/planets/approx_pos.html), [US Naval Observatory seasons/orbit explanation](https://aa.usno.navy.mil/faq/seasons_orbit).

The File / Edit / View menus provide setup commands, resets and window access. Annual context can be dragged, resized, maximized/restored, minimized to a tab at the top of the workspace, or closed. Reopen it with View → Annual Earth–Sun context; View also resets its layout. Visibility is remembered on this browser, while minimizing/restoring keeps its current size and position. Window actions preserve live playback and inspection state.

Position and velocity are calculated analytically from the epoch and total elapsed time. A monotonic clock anchors playback independently of frame rate. Speed changes preserve elapsed time. Scene edits restart at zero; timeline scrubbing pauses. Hiding the app pauses playback, and update gaps longer than five seconds pause at the last displayed state. Playback never resumes automatically. Custom coordinates stay static because no velocity is assigned.

Saved JSON includes a separate playback object (elapsed_s, duration_s, rate) and reopens paused at the saved time. Older setups load at zero. Derived states are recomputed; invalid loads leave the current setup intact. The analyze --scene command also honors the saved elapsed time. Refreshing a workspace preserves its saved model and user setup files. The earlier --time command flag is accepted for compatibility; all workspaces now include playback.

UTC advances with civil calendar arithmetic; leap seconds are omitted. Manual Sun positions stay fixed; date-based positions follow evolving UTC. Inertial body orientation stays fixed. Earth-center-ray visibility and irradiance update in the simulation readings; decoded geometry stays a neutral inspection preview. J2, finite-disc eclipse fractions, attitude evolution and time-integrated heating remain pending.

Validation includes 84 Python tests and eleven JavaScript suites. Assembly tests cover reference/configuration/cache integrity, reuse, rotations, translations, reflected winding, authored colors, unknown-color fallback, invalid placements and physical independence from appearance. Tests also include independent Cartesian RK4 gravity propagation, 600 randomized orbital-invariant cases, 730 Python/JavaScript orbit comparisons, 20,000 randomized clock operations and 20,000 pause/resume cycles. Sun tests add 600 randomized date checks, 1,019 Python/JS Sun-and-scene comparisons and 19 independent Horizons vectors. Run tests/*.cjs with Node and a Python executable as its first argument. Mission qualification remains pending.

### Date-based Sun positioning

New playback workspaces start with Options → Simulation → Sun positioning → From simulation date. Set start UTC under Orbit & part, or use Edit start date. Playback and scrubbing recompute direction and Earth–Sun distance from start UTC plus elapsed time. Manual placement retains its settings. Legacy files without scene.sun_mode stay manual. The optional mode is date or manual; scene.sun retains manual inputs even in date mode. Derived Sun state is recalculated on load and by analyze --scene.

The offline algorithm uses [JPL's approximate elements, Table 1](https://ssd.jpl.nasa.gov/planets/approx_pos.html): negate the Earth–Moon barycenter's heliocentric position, then rotate into fixed J2000 equatorial axes. The whole run must fit 1800-01-01 inclusive through 2050-01-01 exclusive. Manual mode keeps the wider calendar limits.

The model uses the Earth–Moon barycenter as an Earth-center proxy and civil UTC as a TDB proxy. No lunar correction, light-time, aberration, nutation or leap-second conversion is applied. It is a geometric approximation, not an apparent sky-position model or a precision ephemeris. Body axes remain inertially fixed; Earth masking still checks only the Sun-center ray.

Independent [NASA/JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) vectors cover 19 dates from 1800 to the end of 2049, including seasons, leap days and J2000. Queries use geometric Sun relative to Earth center, ICRF equatorial, km, UT and no light-time/aberration. Frozen responses/provenance are in tests/fixtures/horizons_sun.json and horizons_sun_response.txt; tests run offline. Sampled maximum discrepancies are 19.134 arcseconds in direction and 7,641.814 km in range. Fixture acceptance limits are 30 arcseconds and 12,000 km; this is not a guaranteed error bound for all dates.

Part location can follow the circular orbit's starting position or use custom Earth-centered inertial X/Y/Z coordinates in km. In custom mode no velocity is assigned, and period/speed are labeled as reference-orbit values. Custom part coordinates must lie outside the reference Earth sphere and outside the Sun.

Use the visual starting-position slider under Options → Orbit & part to place the part. It covers 0..360 degrees in 0.1-degree steps and stays linked to the exact Starting position field. The marker, Sun-center-ray visibility and irradiance update immediately. Custom X/Y/Z mode disables this slider and preserves custom coordinates. Save/load and Reset example synchronize both angle controls.

With Show triangle edges off, the embedded CAD viewer uses depth-tested solid rendering and smooth display normals across gentle (up to 30-degree) changes in face direction. Sharp creases are preserved. Triangle edges appear only when requested. A Canvas compatibility renderer reduces antialias seams if WebGL is unavailable. Smoothing affects appearance only: imported positions, triangle topology and the mesh used for analysis remain unchanged.

Sun placement uses right ascension (0..360 degrees), declination (-90..90 degrees) and Earth-to-Sun distance (0.01..1000 AU). These are hypothetical manual locations rather than date-based predictions. Coordinates and distances are computed numerically; the Sun icon is a schematic direction cue because the Earth, part and real Sun cannot be usefully shown at one scale.

The scene calculates the part-to-Sun unit vector and inverse-square irradiance from a 1361 W/m² reference at 1 AU. It checks the finite line segment from the part reference point to the Sun center against a spherical Earth. The displayed direct beam becomes zero when that center ray is blocked. This is not a finite-disc eclipse or penumbra calculation. Nearby Sun scenarios have especially coarse source-size approximations.

For analysis, body axes remain parallel to J2000 inertial axes. Preview camera movement does not affect those axes or the physical light direction. Decoded-geometry colors use neutral inspection lighting and convey no simulated exposure, self-shadowing or absorbed power. Sun direction, beam intensity and Earth masking remain available in Simulation readings and saved-time analysis.

Saved scene settings can drive the Python mesh exposure engine, which does perform sampled mesh self-shadowing:

    python -m spacecad analyze work/application/geometry/model.json --scene work/application/example-scene.json --samples 4 --output work/scene-exposure

The scene option supplies the Sun direction and irradiance instead of the standalone --sun and --irradiance inputs. Body material/coating mapping and optical coefficients still need review before absorbed-power interpretation.

Altitude is radial height above a 6378.137 km reference sphere, not geodetic altitude. The WGS84 gravitational parameter is 398600.4418 km³/s². Definitions and constants are documented in spacecad/orbit.py; see [NGA WGS84](https://earth-info.nga.mil/?action=wgs84&dir=wgs84) and [element-to-state conventions](https://docs.poliastro.space/en/stable/autoapi/poliastro/core/elements/).

Python tests cover initial-state directions, circular energy, angular momentum, Kepler period scaling and invalid inputs. Browser calculations are compared against Python across 61 configurations:

    node tests/test_orbit_browser.cjs path/to/python.exe

These checks do not replace future GMAT/independent orbit-validation comparisons. The embedded geometry camera can also be tested with:

    node tests/test_geometry_browser.cjs
    node tests/test_mesh_render.cjs

Sun geometry is tested against Python across 100 scenarios, with controller save/load and legacy-setup checks:

    node tests/test_scene_browser.cjs path/to/python.exe
    node tests/test_playback_controls.cjs

Solar references: [NASA irradiance](https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science), [IAU astronomical unit](https://www.iau.org/static/resolutions/IAU2012_English.pdf), and [NASA Sun radius](https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html).

## Read a native SolidWorks part locally

The user keeps test parts in the CAD Files FOR DEVELOPMENT ONLY folder. Check it for new and previous test files.

    python -m spacecad import-sldprt "CAD Files FOR DEVELOPMENT ONLY/Rocket (Model 1).SLDPRT" --output work/rocket-native

Open work/rocket-native/report.html. The folder also contains model.json, import.json, and the extracted preview.png when available. The importer refuses to overwrite existing import outputs; choose a new folder for another run.

The native import command reviews geometry and metadata only. To run a single-direction sunlight calculation separately:

    python -m spacecad analyze work/rocket-native/model.json --sun 0 0 1 --samples 4 --output work/rocket-exposure

The analyze command also accepts a supported SLDPRT directly. Ray casting is currently brute force, so it can be slow for real CAD meshes. Imported surfaces have no assumed absorptance or emissivity; absorbed power remains unavailable until reviewed values and their sources are assigned.

## Optional exporter on a computer with SolidWorks

SolidWorks is not installed on the development computer. The original PowerShell bridge remains an experimental alternative for another computer; native import above is the primary path here.

1. Open a saved SLDPRT in SolidWorks with the intended configuration active.
2. Assign engineering materials to the part or its bodies.
3. Run the exporter in Windows PowerShell 5.1:

       powershell -File .\tools\Export-SolidWorksPart.ps1 -OutputPath .\work\my-part.json

4. Review the JSON. Every component has a material name, database reference, triangle geometry in meters, and a separate surface record. Supply solar absorptance and a source only if known; unknown values stay null.
5. Run a single-direction exposure calculation:

       python -m spacecad analyze work/my-part.json --sun 0 0 1 --samples 8 --output work/my-part

The Sun vector points **from the part toward the Sun** in model coordinates. Output includes a JSON result and an HTML report. The exporter does not change or save the CAD document. It refuses assemblies and surface bodies for now rather than producing an incomplete model. Treat native export as experimental until geometry and material assignments have been checked on your model.

## Analysis assumptions

- Static geometry, one body-frame Sun direction, parallel rays, opaque occluders.
- Solar irradiance is an explicit input in W/m²; the demo value is 1361, not a date-dependent Sun model.
- Areas use meters and square meters; radiative input uses watts.
- Visibility is sampled uniformly over each triangle, so partial shadows need convergence checks.
- Outward-facing triangle winding is required. Open meshes are allowed for intentionally one-sided panels.
- Incident optical power and absorbed solar power are distinct. Missing surface absorptance produces no absorbed-power estimate.
- Bulk material and rendering color do not determine a coating's solar absorptance or infrared emittance.
- This milestone does not calculate temperature, electrical power, orbital survival, or qualification.
- Brute-force ray casting is suitable for small test meshes; large CAD tessellations need acceleration.

## Import design

SolidWorks is the preferred authoring source. The local native reader produces a portable JSON analysis package without CAD software. Material labels, configuration assignment strings, raw embedded physical-property values, and source stream names remain traceable. Physical-property units and applicability, configuration-to-mesh associations, assembly instances, and face-level coatings need further work. No default material is silently assigned.

STL can later be supported as geometry with explicit units and manually supplied metadata; it is not the primary workflow.

The supplied production pipeline is a planning reference. The user expanded its scope to general space-exposed parts and prioritized native SolidWorks metadata. Its proposed stack, schedule, external installations, publication steps, and license remain proposals rather than automatic actions. No license has been selected.

## Sources and next gates

- [SolidWorks face tessellation](https://help.solidworks.com/2026/English/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IFace2~GetTessTriangles.html): graphics tessellation; accuracy depends on CAD image-quality settings.
- [Part material names and databases](https://help.solidworks.com/2024/english/api/sldworksapi/solidworks.interop.sldworks~solidworks.interop.sldworks.ipartdoc~getmaterialpropertyname2.html).
- [NASA thermal-control overview](https://www.nasa.gov/smallsat-institute/sst-soa/thermal-control/): surface optical properties.
- [Pinned native reader](https://github.com/XRTC5/sldprt-export/tree/31d3b5a9b115d9cbfc19bbf10906fcc29e8e3c57): saved display-mesh decoding, MIT license.

Next: check more native parts, compare decoded dimensions/material assignments against a known CAD reference, and resolve body/configuration mapping. Keep assembly support separate until it is verified. Then implement and validate orbit/eclipse geometry against independent references.
