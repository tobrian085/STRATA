# STRATA

**Spacecraft Thermal, Radiation, & Attitude Testing Architecture**

Space-environment analysis for imported CAD parts and assemblies. CubeSats are one use case; the model may represent a bracket, panel, instrument housing, or another exposed component.

## Current milestone

Working: a Python analysis core with no package installation required, a sample two-panel model, material review, sampled self-shadowing for one Sun direction, and an HTML report.

Native part import now works without SolidWorks for the supported modern chunk container and saved display-mesh layout. The importer verifies block checksums, reads triangle strips in meters, checks mesh topology, extracts the saved preview, and reads embedded material/configuration XML. It uses a pinned, MIT-licensed reader with bounded decoding; see THIRD_PARTY_NOTICES.md.

Native import also handles spacex.SLDPRT: 25,350 usable triangles from 25,446 saved display triangles, with 192 tables and 42 verified stream checksums. The first header word is a per-file identifier, not a fixed magic signature; recognition still requires the supported version, bounded named streams, valid CRCs and supported mesh layout. Exactly repeated-vertex zero-area display triangles are omitted with explicit counts and a warning; distinct vertices that collapse during welding and other degenerate geometry remain errors. The current-model report shows cleanup and topology counts. This capsule mesh has 16 open boundary edges and two connected shells, so it is not reported as a verified watertight solid. Independent CAD comparison remains pending.

Tested on Rocket (Model 1).SLDPRT: 748 triangles, 368 welded vertices, one closed shell, 40 verified blocks, and an embedded Titanium Ti-8Mn, Annealed material record assigned to the Default configuration. This file's saved preview depicts a bracket-shaped part.

Native assembly import now reads Piston.SLDASM: four placed components, 16,496 triangles, 200 face tables and 43 verified blocks. Saved appearances are blue Clamp, red Piston Head, yellow Piston Pin and green Piston Rod. The pin can be occluded by the head in the assembled view. Component transforms are applied in meters; normals are smoothed within components only. CAD colors are display properties and do not assign thermal or optical coefficients.

    python -m strata workspace "CAD Files FOR DEVELOPMENT ONLY/Piston.SLDASM" --output work/piston-app
    python -m strata import-cad "CAD Files FOR DEVELOPMENT ONLY/Piston.SLDASM" --output work/piston-import

Import limits: exact B-rep surfaces and editable features are not reconstructed. Assembly support covers the observed complete, visible flat-assembly cache profile and a single saved display state. Nested, flexible, virtual, hidden, suppressed, stale, simplified or assembly-feature profiles are rejected. Solid component overrides and a conservative validated single-body appearance profile are supported; unresolved color mapping stays gray with a warning. Textures and general face/body appearance mapping remain pending. No historical external reference paths are opened. Independent dimensional/material comparison in SolidWorks remains pending.

The application includes circular two-body time propagation and approximate date-based Sun positioning. Pending: higher-fidelity orbits/ephemerides, finite-disc eclipses, attitude histories, sweeps, solar-cell power, broader assembly profiles, higher-fidelity thermal response, and other environment modules. Actual NASA GMAT R2026a comparisons have now been run across 2026; the matched two-body reference passes, and the new Cartesian J2 comparison also passes its reference-year gate. No published-hardware thermal comparison has been run.

## Portable Windows desktop app

Extract the full Windows x64 ZIP and double-click `STRATA.exe`. Keep the `_internal` folder beside it. STRATA opens in its own window and includes Python and the native CAD reader. The app uses the Windows [Microsoft Edge WebView2 Runtime](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution), which must be present on the computer. CAD import and analysis run locally. Closing the STRATA window stops the local import service.

The desktop app starts without a model or any open panes. Use **View → Restore workspace layout** to open the standard layout. Load a part, assembly, or saved project with **Import CAD**, and save your work with **File → Export project**. Window layout and theme preferences use a separate desktop profile under `%LOCALAPPDATA%\STRATA`. A `desktop.log` file in that folder records startup errors. The existing browser launcher remains available for browser-based development.

Build the desktop ZIP on Windows using x64 Python 3.12:

    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r requirements-desktop.txt
    .venv\Scripts\python.exe tools/build_desktop.py --zip

The executable and ZIP are generated under the ignored `outputs/desktop` folder. The bundle contains the application assets, reader, and validation reports. Development CAD fixtures are local test inputs and stay out of the distribution. Use `--output` to build into a new directory when a prior build exists.

Run `node tools/verify_desktop.cjs outputs/desktop/STRATA-portable/STRATA.exe` on a development Windows machine with Playwright and the optional local CAD fixtures. The test runs against the frozen executable in an isolated WebView2 profile and exercises the import picker, model report, thermal solver, Piston Sun-direction response map against independent projections, project export and reopen, empty startup with saved panes, Close Model cleanup, and shutdown. If WebView2 cannot render in a restricted test session, append `--check-packed-service` to run the same checks against the bundled service and UI in Chrome. Use the default check on an interactive Windows desktop for WebView2 coverage.

## Run the demo

Requires Python 3.11 or newer. The Python standard library and vendored reader are sufficient; no pip installation is needed.

    python -m strata demo --output work/demo

Open work/demo/report.html. The synthetic example is a 1 m² plate with an opaque 0.25 m² blocker in front of it. Its illustrative surface properties are explicitly labeled; they are not material recommendations.

    python -m unittest discover -s tests -v

You can also run the demo from PowerShell on Windows.

    .\Start-STRATA-Demo.ps1

The launcher locates Python and opens the report. If Windows blocks the script, run the Python demo command above.

## Orbit setup application

Create the application workspace without an active model:

    python -m strata workspace --output work/application

Use **Import CAD** to open a part, assembly or project. The **Active model** bar appears after a successful model load and updates each time another model opens. To build a workspace with a specific part already open, pass its CAD path to the workspace command.

Open work/application/Start-STRATA.cmd to start the local application and open it in your browser. Keep its console window open while working. Alternatively, run:

    python -m strata serve --workspace work/application --port 8773 --open-browser

The service listens only on this computer and uses the existing native reader; SolidWorks and an internet connection are not required. Opening index.html directly still supports the embedded model and JSON exchange, but importing native CAD requires the local service. Decoded geometry is embedded beside the orbit preview with independent rotate, pan, zoom, edges and reset controls. File → Current model report opens details for the active model.

File → Import file accepts supported .SLDPRT/.SLDASM files, exported projects, decoded-model JSON and simulation setups. Successful CAD import replaces the active model and opens its geometry pane; invalid input leaves the current model intact. File → Export project saves the model, component colors/material metadata and simulation setup together as JSON. Export decoded model saves geometry and metadata only; Save simulation setup saves scene inputs without the mesh. These exports do not produce editable SolidWorks or STEP geometry. Imports and exports are limited to 64 MiB, with at most 250,000 triangles. Imported models stay in memory: export a project before closing or reloading to retain them. Source CAD files are never overwritten. **File → Close Model** unloads the active model, clears its thermal setup and results, and returns to the empty workspace. Playback pauses at the selected time and the orbit and Sun setup remain available.

Decoded geometry is an inspection-only preview with neutral studio lighting. Sun position, Earth shadow, elapsed time and invalid simulation inputs cannot change its lighting, camera or opacity. It redraws for inspection controls or viewport resizing, rather than each simulation frame. The viewer has no simulation-lighting input, and camera edits never alter simulation state or the analysis mesh.

At narrower window sizes the panels stack vertically. The embedded viewer uses the decoded native triangles; the Earth-centered preview continues to use a location marker at planetary scale.

Set altitude in km, inclination and RAAN in degrees, start UTC and starting argument of latitude under Edit → Orbit & part. The example is 500 km at 51.6 degrees. The preview shows a spherical Earth and reference orbit, with a part marker that moves during playback. Data → Simulation readings shows current state, period and speed in the Earth-centered J2000-equatorial inertial frame.

Save scene setup downloads JSON with the orbit inputs, manual Sun/part locations, derived state, illumination and model reference. Load setup validates inputs and recomputes derived values rather than trusting saved results. Legacy orbit-only files load with the default manual Sun scenario and an explicit message. The example-orbit.json and example-scene.json files provide starting points. Settings are not automatically persisted; save them before closing or reloading.

Every workspace includes time playback, File / Edit / View menus and date-based/manual Sun modes. The older static app has been retired. Existing saved setups remain loadable. Attitude histories and finite-disc eclipses are pending. The epoch labels the initial state and does not move a manual Sun. For equatorial orbits, RAAN is a reference convention because the ascending node is undefined.

## Time playback

Create the application in a new output folder:

    python -m strata workspace "CAD Files FOR DEVELOPMENT ONLY/Rocket (Model 1).SLDPRT" --output work/playback

Open work/playback/index.html locally. Play/pause, reset, replay, the timeline and exact elapsed-seconds entry control motion. Speed ranges from 0.1 to 10,000 times real time; run length is limited to 366 days and valid calendar years 1..9999. Use one orbit chooses the reference period. Runs stop at the endpoint. The starting-position slider changes the epoch state; the timeline inspects the evolving state without changing that starting angle.

The main page uses a compact engineering layout: File / Edit / View / Data menus and active-model strip, central geometry/environment panes, bottom playback/timeline and status bar. Edit opens orbit, Sun and playback sections in a Properties window; View provides components and appearance; Data provides eclipse results, simulation readings and assumptions. The separate Options tab has been removed. Opening, minimizing or closing properties preserves the inspection camera and simulation time.

View → Appearance offers System, Light and Dark with a monochrome interface, blue Earth, warm yellow/orange Sun and preserved native CAD colors. Unassigned geometry stays gray. System follows the device appearance and responds to changes. The selection is remembered on the current device/browser when storage is available. Switching themes preserves the inspection camera and simulation state.

Geometry navigation is direct: left-drag rotates freely through all angles; middle-drag or Shift-drag pans; wheel zooms. Double-click or Fit / reset restores the camera. Arrow keys rotate, +/- zoom and Home resets. Edges is beside the viewport. There are no geometry rotation/zoom sliders or tilt stops. Neutral inspection lighting and CAD data remain independent of the simulation.

The timeline uses a fixed integer display range, mapped into the clock's exact elapsed seconds. This avoids browser rounding beyond fractional run durations at the endpoint. Scrubbing pauses playback without rewriting the range control's native drag state. Resetting after either a dragged endpoint or automatic completion leaves the slider immediately usable. The elapsed-seconds field remains available for precise entry; timeline resolution is one millionth of the run duration.

When no explicit end date is selected, requested date ranges up to 24 hours use one complete orbit, including when the part starts at a nonzero angle. Altitude changes recalculate its full period. Requested ranges longer than 24 hours keep their complete duration across scene edits. The timeline displays its actual span. Use one orbit restores automatic period following, even for high orbits with periods longer than a day. Saved setups include timeline_span (orbit or date-range). Legacy short runs are adjusted with a visible message; elapsed time is kept when it fits the new span. Requested hours stay exactly as entered while typing and across scene edits; the resulting timeline span is shown separately. Saved setups retain requested_range_hours as well as the actual playback duration and span mode. Source setup files are not rewritten.

The separate annual context window shows Earth relative to the Sun in the orbital plane, projected north, current Earth–Sun distance, solar latitude and which hemisphere tilts toward the Sun. It updates from simulation UTC during playback and scrubbing. Manual Sun mode is identified as hypothetical and does not claim a seasonal date. The reference circle, body sizes and projected north indicator are schematic. The local Earth disc now shows its illuminated hemisphere from the same three-dimensional Sun vector; exposure/eclipse calculations retain the existing center-ray model. The view uses fixed J2000 axes and the existing approximate ephemeris, not a new precision seasonal model. References: [JPL approximate elements](https://ssd.jpl.nasa.gov/planets/approx_pos.html), [US Naval Observatory seasons/orbit explanation](https://aa.usno.navy.mil/faq/seasons_orbit).

All seven panes—decoded geometry, simulated geometry, environment, playback, annual context, eclipse results and properties—can be minimized, maximized/restored or closed. Minimized panes appear in the top workspace tray; View reopens display panes and restores the default layout, while Data reopens Eclipse results. Annual context, eclipse results and properties can also move and resize. The browser workspace remembers pane visibility. The desktop app starts with all panes closed and retains their saved positions and sizes for when you reopen them. When every pane is closed, click **Import CAD** to load a model directly, or open a pane from **View**. The getting-started message and import button are hidden when any pane is open or minimized. Window actions preserve live playback and inspection state.

Position and velocity are calculated analytically from the epoch and total elapsed time. A monotonic clock anchors playback independently of frame rate. Speed changes preserve elapsed time. Scene edits restart at zero; timeline scrubbing pauses. Hiding the app pauses playback, and update gaps longer than five seconds pause at the last displayed state. Playback never resumes automatically. Custom coordinates stay static because no velocity is assigned.

Saved JSON includes a separate playback object (elapsed_s, duration_s, rate) and reopens paused at the saved time. Older setups load at zero. Derived states are recomputed; invalid loads leave the current setup intact. The analyze --scene command also honors the saved elapsed time. Refreshing a workspace preserves its saved model and user setup files. The earlier --time command flag is accepted for compatibility; all workspaces now include playback.

UTC advances with civil calendar arithmetic; leap seconds are omitted. Manual Sun positions stay fixed; date-based positions follow evolving UTC. Inertial body orientation stays fixed. Earth-center-ray visibility and irradiance update in the simulation readings; decoded geometry stays a neutral inspection preview. Cartesian J2 force integration includes short-period orbital motion. Finite-disc eclipse fractions, attitude evolution and higher-fidelity thermal response remain pending.

Validation includes 115 Python tests and 29 JavaScript suites. J2 adds a published Sun-synchronous rate benchmark, an independent five-day Cartesian J2 integration, 1,000 Python/JS state comparisons, full-year numerical convergence, a fresh GMAT reference year and additional orbital cases. Range tests cover exact short/leap/year spans, cache cancellation, energy integration, exports and disabled no-end behavior. File-exchange tests cover project/model round trips, transactional invalid loads, local native import, request-origin/size validation and report escaping. Window tests cover all seven panes, the exact empty-state condition, default/migrated layouts, grouped tabs, four docking zones, cancellation, persistence, 700 placement cycles and bounded stacking beneath menus. Assembly tests cover reference/configuration/cache integrity, reuse, rotations, translations, reflected winding, authored colors, unknown-color fallback, invalid placements and physical independence from appearance. Tests also include independent Cartesian RK4 gravity propagation, 600 randomized orbital-invariant cases, 730 Python/JavaScript orbit comparisons, 20,000 randomized clock operations and 20,000 pause/resume cycles. Sun tests add 600 randomized date checks, 1,019 Python/JS Sun-and-scene comparisons and 19 independent Horizons vectors. Eclipse tests compare 12,000 states with independent segment/sphere geometry and nine date-based event runs with Python, including full-year scanning, critical beta, narrow grazing, clipping and phase invariance. Environment-camera tests include 5,000 mixed rotations and 40,000 zoom operations, finite rendering at extreme scales and source preservation. Run tests/*.cjs with Node and a Python executable as its first argument. Isolated Chrome checks additionally exercise actual imports/exports, eclipse results and event seeking, year-long analysis, all-pane controls and unrestricted Earth-view navigation during playback without changing physical inputs. Mission qualification remains pending.

### J2 and explicit simulation dates

Data replaces Analysis tools. Data → Earth flattening (J2) opens the shared orbit settings with the J2 checkbox focused. New workspaces enable J2; saved setups without the optional orbit.j2 boolean retain two-body behavior. The J2 option now numerically propagates Cartesian position and velocity from a circular osculating initial state, rather than rotating a fixed circular plane. Central gravity plus J2 changes radius, speed, phase and osculating orbital plane. WGS84 constants are retained (J2 1.08262668e-3, radius 6378.137 km, mu 398600.4418 km³/s²). Earth-pole orientation uses IAU 1976 precession and the full 106-term IAU 1980 nutation series; polar motion and precision UTC/TT conversions are not modeled. Eighth-order modified-midpoint extrapolation uses fixed epoch-aligned checkpoints (at most 600 s, otherwise reference period / 80) and quintic Hermite dense output. Seeking never changes the integration grid. The displayed mean node rate is only the first-order estimate; actual drift and illumination come from the propagated state. The orbit guide shows the instantaneous osculating ellipse. There is no drag, higher-degree/tesseral gravity, third-body force, SRP or maneuver model. Legacy files with no j2 flag keep two-body behavior; saved node-only J2 setups are recalculated with a visible migration notice.

Reference equation and worked Sun-synchronous case: [FreeFlyer J2 guide](https://ai-solutions.com/_freeflyeruniversityguide/j2_perturbation.htm), with additional background in [NASA on-orbit environments](https://ntrs.nasa.gov/api/citations/20200007746/downloads/20200007746.pdf). The worked example's Earth constants differ slightly from ours. The independent Cartesian check validates the secular node trend within 2%; it does not establish Cartesian trajectory accuracy or replace GMAT qualification.

Edit → Orbit & part places the optional end UTC directly below the start date and time. Data → Simulation dates opens the same section. A valid end overrides the requested-hours/one-orbit policy and uses exactly start-to-end, including a one-second or one-hour run. It must follow the start, stay within 366 days and fit the entire chosen Sun model's date bounds. Use Clear end date to restore the original orbit/hours policy. Requested hours are disabled while an end date is selected. Setup/project exports retain end_date_utc and timeline_span: end-date. Loading requires the end and stored duration to agree; inconsistent files are rejected before changing the scene. Old setups remain supported.

Data → Date-range report is disabled and gray without a valid end date, and its router also blocks opening it. A selected end triggers cancellable background data generation. Clearing or invalidating dates removes old data and disables exports. The report uses the existing Properties window, which can expand, maximize, minimize or close. It includes exact range duration, sunlight/eclipse totals and event intervals, longest/shortest clipped eclipse, longest sunlight, phase cycles, node rate/drift, start/end mean RAAN and Cartesian states, sampled beta/Sun-distance/irradiance/speed extrema, mean direct beam and incident beam energy per unit normal area. Static custom parts get position/illumination data with zero assigned velocity and no orbital-drift claims.

JSON exports the full report, source-model reference, all eclipse intervals, assumptions and sampled history; CSV exports time, position, velocity, RAAN, node drift, beta, Sun distances, beam irradiance and shadow state. Samples include both exact endpoints. Target spacing is the smaller of 60 seconds and 1/120 of the reference orbit, capped at 20,001 samples for long runs. Extrema may miss events between samples. Flux is linearly interpolated between samples and integrated only over computed sunlight intervals, so eclipse boundaries are not inferred from the coarse history. Energy and flux extrema remain numerical approximations. Beam energy is J/m² (also displayed in kWh/m²) normal to the ray, not CAD absorbed heat or electrical power. Full geometry self-shadowing, surface coefficients, thermal response and attitude integration are not applied to these range totals.

### Eclipse results and environment camera

Open Data → Eclipse results, or use Eclipse results beside the playback controls. The window shows current Sun-center visibility; signed beta angle between the orbit plane and Earth-to-Sun direction; critical beta magnitude; frozen-current-Sun eclipse fraction and sunlight/eclipse duration per orbit; and totals over the selected timeline. Run totals follow the evolving Sun in date mode. The event table lists entry/exit UTC and clipped interval durations, with 50 rows per page. Go seeks to an interval's start and pauses playback. Export results downloads all intervals and model assumptions as JSON. Intervals touching a run boundary are labeled as clipped; a run beginning in eclipse does not invent an earlier entry. Custom static locations show current visibility but have no orbital eclipse schedule.

The timeline has a separate pale-blue sunlight/dark-blue eclipse strip with a white current-time marker. Interval widths below a display pixel are expanded for visibility; use the table/export for timing. Calculations are cached by orbit, Sun settings and run duration. Date-mode scans yield between chunks so the interface stays responsive; edits cancel old work and clear stale results. Playback, theme, window and camera changes reuse the cache. Invalid simulation inputs disable result export and hide old totals.

The event model matches the existing finite segment from the part reference point to the Sun center against a 6378.137 km spherical Earth. It does not compute partial solar-disc coverage. For an orbit radius r and Sun distance D, the angular radius of the shadow cap about the anti-Sun direction is asin(R/r) + asin(R/D). Projecting the Sun into the orbital plane gives the frozen-Sun eclipse half-angle, and division by pi gives the orbit fraction. As D tends to infinity, this reduces to the standard cylindrical-shadow formula acos(sqrt(1-(R/r)^2)/cos(beta))/pi, with zero duration above critical beta. Manual Sun events with J2 disabled are analytic; changing Sun or precessing-plane events use adaptive angular bounds down to 0.02 s time cells, including possible narrow events between ordinary sample times. That is numerical resolution, not physical accuracy; events shorter than it may remain unresolved. The Sun's millisecond timestamps are included in the bounds. Spherical shadow geometry, the approximate ephemeris and the simplified node-only J2 model remain accuracy limits. Background on beta/eclipses: [NASA-hosted satellite thermal-design lecture](https://ntrs.nasa.gov/api/citations/20230001953/downloads/ENAE%20691%20Spring23%20Thermal%20Cottingham.pdf). Actual year-long GMAT evidence and the textbook comparison are available under Data → Validation. The matched two-body reference passes; full-force J2 remains outside the gate.

The Earth / part / Sun view has its own display-only quaternion camera: left-drag rotates through full turns on either axis, middle-drag or Shift-drag pans, and wheel zoom has no application minimum or maximum. Arrow keys rotate, +/- zoom, and Home, double-click or Fit / reset view restores it. The camera continues to work during playback. Logarithmic zoom remains reversible even beyond floating-point scale; only drawing coordinates are clipped to keep the canvas finite. None of these controls can write altitude, inclination, RAAN, starting position, custom coordinates, Sun settings, physical attitude or clock state. The independent CAD inspection camera is unchanged.

### Date-based Sun positioning

New playback workspaces start with Edit → Sun positioning → From simulation date. Sun positioning prominently shows the simulation start UTC with Change start date & time, which opens and focuses the shared start-date field under Orbit & part. Playback and scrubbing recompute direction and Earth–Sun distance from start UTC plus elapsed time. Manual placement retains its settings. Legacy files without scene.sun_mode stay manual. The optional mode is date or manual; scene.sun retains manual inputs even in date mode. Derived Sun state is recalculated on load and by analyze --scene.

The offline algorithm uses [JPL's approximate elements, Table 1](https://ssd.jpl.nasa.gov/planets/approx_pos.html): negate the Earth–Moon barycenter's heliocentric position, then rotate into fixed J2000 equatorial axes. The whole run must fit 1800-01-01 inclusive through 2050-01-01 exclusive. Manual mode keeps the wider calendar limits.

The model uses the Earth–Moon barycenter as an Earth-center proxy and civil UTC as a TDB proxy. No lunar correction, light-time, aberration, nutation or leap-second conversion is applied. It is a geometric approximation, not an apparent sky-position model or a precision ephemeris. Body axes remain inertially fixed; Earth masking still checks only the Sun-center ray.

Independent [NASA/JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) vectors cover 19 dates from 1800 to the end of 2049, including seasons, leap days and J2000. Queries use geometric Sun relative to Earth center, ICRF equatorial, km, UT and no light-time/aberration. Frozen responses/provenance are in tests/fixtures/horizons_sun.json and horizons_sun_response.txt; tests run offline. Sampled maximum discrepancies are 19.134 arcseconds in direction and 7,641.814 km in range. Fixture acceptance limits are 30 arcseconds and 12,000 km; this is not a guaranteed error bound for all dates.

Part location can follow the circular orbit's starting position or use custom Earth-centered inertial X/Y/Z coordinates in km. In custom mode no velocity is assigned, and period/speed are labeled as reference-orbit values. Custom part coordinates must lie outside the reference Earth sphere and outside the Sun.

Use the visual starting-position slider under Edit → Orbit & part to place the part. It covers 0..360 degrees in 0.1-degree steps and stays linked to the exact Starting position field. The marker, Sun-center-ray visibility and irradiance update immediately. Custom X/Y/Z mode disables this slider and preserves custom coordinates. Save/load and Reset example synchronize both angle controls.

With Show triangle edges off, the embedded CAD viewer uses depth-tested solid rendering and smooth display normals across gentle (up to 30-degree) changes in face direction. Sharp creases are preserved. Triangle edges appear only when requested. A Canvas compatibility renderer reduces antialias seams if WebGL is unavailable. Smoothing affects appearance only: imported positions, triangle topology and the mesh used for analysis remain unchanged.

Sun placement uses right ascension (0..360 degrees), declination (-90..90 degrees) and Earth-to-Sun distance (0.01..1000 AU). These are hypothetical manual locations rather than date-based predictions. Coordinates and distances are computed numerically; the Sun icon is a schematic direction cue because the Earth, part and real Sun cannot be usefully shown at one scale.

The scene calculates the part-to-Sun unit vector and inverse-square irradiance from a 1361 W/m² reference at 1 AU. It checks the finite line segment from the part reference point to the Sun center against a spherical Earth. The displayed direct beam becomes zero when that center ray is blocked. This is not a finite-disc eclipse or penumbra calculation. Nearby Sun scenarios have especially coarse source-size approximations.

For analysis, body axes remain parallel to J2000 inertial axes. Preview camera movement does not affect those axes or the physical light direction. Decoded-geometry colors use neutral inspection lighting and convey no simulated exposure, self-shadowing or absorbed power. Sun direction, beam intensity and Earth masking remain available in Simulation readings and saved-time analysis.

Saved scene settings can drive the Python mesh exposure engine, which does perform sampled mesh self-shadowing:

    python -m strata analyze work/application/geometry/model.json --scene work/application/example-scene.json --samples 4 --output work/scene-exposure

The scene option supplies the Sun direction and irradiance instead of the standalone --sun and --irradiance inputs. Body material/coating mapping and optical coefficients still need review before absorbed-power interpretation.

Altitude is radial height above a 6378.137 km reference sphere, not geodetic altitude. The WGS84 gravitational parameter is 398600.4418 km³/s². Definitions and constants are documented in spacecad/orbit.py; see [NGA WGS84](https://earth-info.nga.mil/?action=wgs84&dir=wgs84) and [element-to-state conventions](https://docs.poliastro.space/en/stable/autoapi/poliastro/core/elements/).

Python tests cover initial-state directions, circular energy, angular momentum, Kepler period scaling and invalid inputs. Browser calculations are compared against Python across 61 configurations:

    node tests/test_orbit_browser.cjs path/to/python.exe

These checks supplement the scoped GMAT eclipse reference; the new Cartesian J2 reference-year gate also passes. The embedded geometry camera can also be tested with:

    node tests/test_geometry_browser.cjs
    node tests/test_mesh_render.cjs

Sun geometry is tested against Python across 100 scenarios, with controller save/load and legacy-setup checks:

    node tests/test_scene_browser.cjs path/to/python.exe
    node tests/test_playback_controls.cjs

Solar references: [NASA irradiance](https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science), [IAU astronomical unit](https://www.iau.org/static/resolutions/IAU2012_English.pdf), and [NASA Sun radius](https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html).

## Read a native SolidWorks part locally

The user keeps test parts in the CAD Files FOR DEVELOPMENT ONLY folder. Check it for new and previous test files.

    python -m strata import-sldprt "CAD Files FOR DEVELOPMENT ONLY/Rocket (Model 1).SLDPRT" --output work/rocket-native

Open work/rocket-native/report.html. The folder also contains model.json, import.json, and the extracted preview.png when available. The importer refuses to overwrite existing import outputs; choose a new folder for another run.

The native import command reviews geometry and metadata only. To run a single-direction sunlight calculation separately:

    python -m strata analyze work/rocket-native/model.json --sun 0 0 1 --samples 4 --output work/rocket-exposure

The analyze command also accepts a supported SLDPRT directly. Ray casting is currently brute force, so it can be slow for real CAD meshes. Imported surfaces have no assumed absorptance or emissivity; absorbed power remains unavailable until reviewed values and their sources are assigned.

## Optional exporter on a computer with SolidWorks

SolidWorks is not installed on the development computer. The original PowerShell bridge remains an experimental alternative for another computer; native import above is the primary path here.

1. Open a saved SLDPRT in SolidWorks with the intended configuration active.
2. Assign engineering materials to the part or its bodies.
3. Run the exporter in Windows PowerShell 5.1:

       powershell -File .\tools\Export-SolidWorksPart.ps1 -OutputPath .\work\my-part.json

4. Review the JSON. Every component has a material name, database reference, triangle geometry in meters, and a separate surface record. Supply solar absorptance and a source only if known; unknown values stay null.
5. Run a single-direction exposure calculation:

       python -m strata analyze work/my-part.json --sun 0 0 1 --samples 8 --output work/my-part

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

Stage 1 reference eclipse evidence is recorded: the matched two-body gate and new Cartesian J2 reference-year gate pass. Their scope remains the recorded starting orbit, controlled point Sun and spherical Earth. Native CAD work also needs independent dimensional/material comparison and broader configuration/body mapping; current assembly support remains limited to its validated saved-cache profile.


## Sun-direction response map

Import a model and open **Data → Sun-direction response**. Choose the number of directions and shadow sampling resolution, then calculate and export the map as JSON. The export lists each Sun vector in the CAD axes and the sunlit projected area for every component in square meters. The whole model casts shadows. The map uses parallel rays, saved mesh normals and opaque geometry.

The tumble mean uses equal-weight directions distributed over the sphere. The six additional model-axis directions provide spot checks and are excluded from the mean. The calculation uses the active geometry. Orbit, eclipse, material and camera settings are separate. Increase the direction count and shadow resolution to check convergence when a result depends on narrow shadows.

Run `node tests/test_sun_response.cjs` to check directional projection of a 10 × 10 × 34 cm box, its analytic 0.039 m² tumble mean, and a hand-computed two-plate shadow. With the workspace server running, `node tools/verify_sun_response_workspace.cjs http://127.0.0.1:8773/` checks native Piston import and map export against independent orthographic area estimates for +X and +Z. It requires the local Piston fixture, Playwright and Chrome.

The 4,096-direction box check returned 0.0390000523 m², a relative error of 0.000134%. The Piston check imported four components and 16,496 triangles. With 16 sphere directions and a shadow resolution of four, the assembly totals differed from the independent 640 × 640 orthographic reference by 0.0842% for +X and 0.0300% for +Z.

## Material-aware thermal screening

Open **Data → Thermal setup**, select each component, and supply material name, mass (kg), specific heat (J/kg/K), solar absorptance, infrared emittance, property sources, initial temperature and internal heat. The effective area radiating to space defaults to mesh surface area and must be reviewed. Mass is never inferred from an open or uncertified CAD volume. A CAD material record can be explicitly assigned after confirming its component and SI units; saved display colors never identify physical properties. Unassigned values block calculation. Incomplete assignments may be saved in a project and resumed later.

Choose **Run thermal analysis**, then use **View → Simulated geometry**. Component-average temperatures color the model using a fixed −100 °C to 200 °C scale; values outside the scale retain their numerical temperature and use the end color. The live table follows the simulation timeline and eclipse state. Its separate display camera changes neither the physical scene nor the neutral decoded-geometry inspector. Export thermal results includes the full sampled history, properties and sources, method, geometry identity and energy totals. Changing geometry or physical setup clears stale results; changing playback speed or camera does not. Project files preserve material assignments, not an unverified cached result.

The screening equation for each component is `m cp dT/dt = alpha S A_solar_visible + Q_EarthIR + Q_albedo + Q_internal − epsilon sigma A_radiating (T^4 − T_background^4)`, with sigma = 5.670374419e−8 W/(m² K⁴). Whole-model BVH rays provide deterministic sampled opaque solar self-shadowing. Surface normals follow saved triangle winding. The fixed inertial body orientation comes from the existing scene; tumbling and attitude histories are not modeled. Shadow samples can be increased for a convergence check; Sun-direction quantization is below 0.25 degrees.

The transient uses adaptive, positive implicit energy-balanced steps (maximum 120 s) clipped to eclipse boundaries and output samples. The local step criterion is 0.0002 K plus a relative term of 1e−6; this is a solver tolerance, not physical accuracy or a bound on total accumulated error. Both terms are exported. History output is capped at 60,001 samples / 1.8 million component values. Timeline seeking interpolates that fixed-epoch history, so backward seeking and playback rate do not change the solution. Short transients can require a shorter requested run to retain display resolution. Energy input, emitted energy, stored energy and residual are exported per component.

Direct Sun, internal heat and 3 K background exchange are the default boundaries. Optional coarse Earth IR assumes 237 W/m² and equivalent-sphere solid-angle coupling; albedo assumes Bond albedo 0.30, its 2/3 Lambert conversion, phase function and far-field disk coupling. Those optional boundaries are screening approximations, especially in LEO; they do not resolve face orientation, Earth texture or weather. See [NASA's thermal-control overview](https://www.nasa.gov/smallsat-institute/sst-soa/thermal-control/).

Each thermal target has one uniform temperature: the whole assembly by default, or separate parts in advanced treatment. There is no contact conduction, intercomponent radiative exchange, through-thickness gradient, temperature-dependent property model, latent heat or FEM solution. Thermal conductivity is therefore not used. Mesh/sampling convergence, measured properties, radiating-area review and independent hardware cases remain necessary for design qualification. Tests include analytic heat-capacity scaling, radiation equilibrium/cooling, energy closure, independent fine-step Python RK4 and exact sampled occlusion fixtures across geometry scales.

## Reproducible GMAT reference

**Data → Validation** links the packaged [report](spacecad/validation/report.html), source scripts, original reports, registered protocol, startup files and evidence hashes. The independent NASA GMAT R2026a run spans 2026-01-01 to 2027-01-01, at 500 km and 51.6° inclination with J2 off. All 5,554 events match; entry/exit errors are below 0.12 s against the predeclared 60 s limit. The maximum daily fraction difference is 0.000003070. Across 54 altitude/beta cases the finite-distance app differs from the textbook parallel-ray formula by at most 0.006191414 absolute, below the predeclared 0.01 absolute limit (one percentage point, not 1% relative). Independent geometric phase integration also checks the formula.

The matched GMAT reference deliberately uses a controlled point Sun and spherical Earth to test the implemented center-ray shadow. Separate untouched-physical-PCK finite-Sun / oblate-Earth evidence is retained; its penumbra segments are not equivalent to binary app events. The earlier full-force GMAT J2 run produced 5,337 events versus 5,315 for the former node-only approximation, with maximum daily fraction difference 0.156752289; that historical failure remains recorded. The current Cartesian J2 model passes a fresh reference-year comparison, detailed below. The passing two-body reference must never be presented as universal mission validation. The test suite parses and hashes the independently generated raw reference and checks every event and daily fraction. The official 404 MB portable GMAT archive remains outside the repository.


## Docking and default workspace

Simulated geometry is now the default left pane, beside Earth, part & Sun, with playback along the bottom. **View → Decoded geometry** opens the optional neutral CAD inspector as another tab; its camera and lighting remain independent. New CAD imports reveal the simulated part. Gray geometry indicates that thermal temperatures have not been calculated; configure material inputs under Data → Thermal setup.

Drag a tab or window title to the left, right, top or bottom edge of the workspace, then release on the snap preview. Dropping on another tab row groups the windows; drag into the middle of the workspace to float. Use the pane's position selector for the same actions without dragging. Arrow keys, Home and End switch grouped tabs. Escape cancels a drag. Minimize, close and maximize keep their previous meaning; layout operations preserve simulation time, physics, material results and cameras.

Dock positions, selected tabs, visibility and floating bounds are remembered locally. STRATA starts with all panes closed when no layout has been saved. Open individual panes from **View**, or choose **View → Restore workspace layout** to open the standard simulation layout. Old visibility settings migrate once, replacing the previous default decoded view with the simulated view while preserving intentionally closed layouts. Layout storage is separate from exported physical project data.

Reproduce the real-browser docking check with `node tools/verify_docking_workspace.cjs http://127.0.0.1:8773/` while the workspace service is running. It uses Playwright and Chrome, and the development Rocket CAD fixture; output goes to the ignored work/docking-browser-checks folder.


## Saved CAD mass metadata

For supported part files, the native reader retains the observed `SW-MassProp-Config-N` saved mass-property records from `docProps/ISolidWorksInformation.xml`. The current Rocket and capsule fixtures contain records; the Piston assembly fixture does not expose one through this reader. Importing preserves original numeric text, configuration index, source and the 14-value record in `model.source.mass_properties` and inspection JSON. It never estimates mass from tessellation, applies material density or treats document display units as raw-cache units.

After importing a part, open **Data → Thermal setup → Material & mass**. Select a saved record, confirm its units and whole-part/configuration applicability, then choose **Use saved mass**. The value is converted to kilograms and its source and selected unit are added to the bulk-property source. Mass starts blank until reviewed; changing it invalidates previous thermal results. Assigning CAD material afterward retains mass provenance. Project export/load preserves the raw metadata and reviewed thermal mass. Older decoded files require re-importing the original CAD to discover the new metadata.

This imports a saved cache rather than recalculating in SolidWorks. Freshness, overrides, hidden bodies and correspondence to visible geometry are not independently established. Assembly-level totals are preserved separately and cannot be assigned to individual thermal components. Missing, duplicate, malformed or unsupported records leave mass for manual entry. Only the observed 14-value layout is decoded; tail flags remain uninterpreted. The first twelve fields match the ordering in the official [SolidWorks Document Manager mass-property reference](https://help.solidworks.com/2025/english/api/swdocmgrapi/SolidWorks.Interop.swdocumentmgr~SolidWorks.Interop.swdocumentmgr.ISwDMConfiguration~GetMassProperties.html), which documents API values in SI; that does not establish units or validity of every raw XML cache. The cache field is identified in [SolidWorks PDM property mapping](https://help.solidworks.com/2025/english/EnterprisePDM/Admin/c_mapping_variables_SOLIDWORKS.htm).

Tests cover source preservation, multiple configurations, assembly-total exclusion, UTF-16, malformed/duplicate/nonfinite/oversized records, display-unit independence and explicit conversions. Actual-browser checks verify thermal use of the reviewed mass, preserved provenance, project round trips and unchanged geometry/orbit inputs.


## Thermal setup layout

**Data → Thermal setup** opens two focused pages: **Material & surface** and **Conditions**. **Material & surface** has searchable material and surface-finish dropdowns, each with an **Enter manually** checkbox. Checking it shows the related property and source fields; unchecking hides them without clearing values. Selecting a saved CAD record previews it and reveals **Apply CAD material**, which copies its values after component/unit review. A pending CAD choice must be applied or changed before Run. Saved mass, unit selection and manual kg input are inline below. The same page contains surface absorptance, emittance, radiating area and their reference. **Conditions** contains initial temperature, internal heat, background radiation, shadow sampling and optional Earth estimates.

The component selector, page tabs and Run/Cancel/Export controls stay visible. Edits remain per component across pages; navigation does not clear results or alter simulation time. The reference text accepts multiple lines, and missing CAD records never produce an unexplained empty dropdown. **Load CAD…** uses the existing model importer. The independent browser check is `node tools/verify_thermal_setup_workspace.cjs http://127.0.0.1:8773/` with the workspace service running and the private development fixtures available.


## Whole-assembly test articles and Load CAD

A newly imported SolidWorks assembly opens as one complete test article in Thermal setup. Its header shows the file and part count; no part selector is shown by default. Supply **total assembly mass**, reviewed effective specific heat/material description and effective surface properties. The solver integrates one uniform assembly temperature using all CAD triangles for sampled solar visibility; display, inspection and project export retain every original part and its geometry. No spatial gradients or mixed-material contact network are implied. A saved assembly-total mass may supply this one target after unit/applicability review.

**Conditions → Thermal treatment → Per part · advanced** enables separate inputs when needed. Switching treatment keeps separate in-session drafts and invalidates previous results. Old projects without a scope field retain their per-part treatment, including incomplete saved inputs. Exported thermal setups/results record `analysis_scope`; new whole-assembly results identify their single node and original part count.

**Run thermal analysis** now shows a prominent state message and progress bar. Missing or invalid properties open the relevant setup page and focus the required field; no material or mass is invented to start a run. Cancel is available during calculation. When the browser cannot start its background worker, the same solver runs in scheduled local chunks; export records the execution mode. Cancellation and physical edits reject obsolete completions.

Simulated geometry shows the current timeline UTC/elapsed time, J2000 position, Sun exposure and incident beam even before thermal properties are supplied. After calculation it also shows temperature and absorbed sunlight. The orbit display and thermal forcing use the same scene-at-time function, including date-based Sun positioning, optional Cartesian J2 gravity and Earth shadow. Choose **Play orbit** in this pane or drag the main timeline to follow heating and cooling. Running preserves the selected time; at the start it correctly shows the assigned initial temperature. Temperature is integrated from the start and depends on thermal history, rather than position alone. Geometry stays centered for inspection and camera gestures do not change physical attitude.

Browser regression: `node tools/verify_thermal_orbit_workspace.cjs http://127.0.0.1:8773/`. It uses clearly labeled synthetic properties only in its isolated browser, checks day/night and temperature at a preselected half-orbit time, deterministic seeking, playback, invalidation, worker fallbacks and cancellation. This supplements the existing thermal solver and native-import checks.

## Thermal calculation and displayed-color verification

Run `node tools/verify_thermal_colors_workspace.cjs http://127.0.0.1:8773/ OUTPUT_FOLDER` with the workspace service running, Chrome/Playwright and the private Piston fixture available. It imports synthetic projects into an isolated browser, calculates using the real worker, exports the history and checks the displayed table, GPU component buffers and actual rendered pixels at selected timeline times. Tests cover exact internal heating, doubled mass, nonlinear radiative cooling, equilibrium, direct sunlight and a full sunlight/eclipse transient against an independently coded RK4 reference with a step-halving convergence check. Native Piston tests verify whole-assembly total heat capacity and per-part color assignments without modifying the original CAD file. Original colors/materials are not used as thermal properties.

The fixed color anchors are −100 °C blue `[22,51,230]`, −25 °C cyan `[0,187,221]`, 50 °C green `[68,204,68]`, 125 °C yellow `[255,204,34]` and 200 °C red `[230,34,17]`, linearly interpolated in RGB. Values outside the scale use the endpoint color while the numerical value remains available. WebGL multiplies the base RGB by geometric studio shading; darker faces do not mean cooler surfaces. The Canvas fallback uses unshaded colors. Tests account for shading, camera rotation, light/dark themes, antialiased boundaries and endpoint saturation. Gray indicates no calculated result. These are uniform target temperatures, not a resolved surface field.

The initial stronger cooling fixture exceeded its 0.10 K comparison tolerance (0.426 K maximum error), exposing accumulated implicit-integration error despite a small energy residual. Tightening the local step criterion reduced it to 0.075 K; the independent orbital comparison is within 0.060 K. These are measured errors for synthetic fixtures, not universal physical-accuracy guarantees. The tests preserve the original acceptance tolerances and separately verify temperature accuracy, energy closure and display mapping.

## Offline material and surface libraries

Under **Data → Thermal setup → Material & mass**, search and select a **Material library** entry to immediately fill its name, specific heat and source reference. The 15 entries cover aluminum 6061-T6, 5083-O and 7075; stainless steels 304/316; OFHC copper; annealed Ti-6Al-4V sheet; nickel alloy 718; PTFE; Kapton polyimide; nylon; G-10 CR; VICTREX PEEK 450G; CoorsTek AD-96 alumina; and MACOR glass ceramic. **Material & surface → Surface finish library** independently fills solar absorptance, infrared emittance and their source. Its eight entries are a representative black-anodized aluminum example, Chemglaze Z-306, AZ-93, AZW/LA-II, AZ-2000-IECW, AZ-400-LSW, ML-210-IB and AZ-1000-ECB.

Preset selection is an explicit assignment. There is no extra Apply step for the library, and no preset is assigned just by importing a model. Mass, effective radiating area, initial conditions, orbit and cameras remain separate. Supply the actual measured or reviewed CAD mass; no density-based mesh mass is inferred. Existing mass and its provenance are preserved when changing presets. Whole-assembly treatment uses the chosen Cp as an effective value; use reviewed effective properties or advanced per-part assignments for mixed materials.

Click or focus the material search to open the available library and saved CAD choices. Type a material, alloy or finish to filter the dropdown; nonmatching choices disappear. Arrow keys and Enter select, Escape closes, and Tab or clicking outside dismisses without changing the current assignment. A no-results message points to manual entry. Material and surface-finish searches use the same behavior.

Each section has an **Enter manually** checkbox, initially unchecked for a new article. Material manual entry reveals name, specific heat and the bulk-property/mass reference. Surface manual entry reveals absorptance, emittance and the optical source. Checking or unchecking only changes visibility: current values, clock and computed history are retained. Choosing a preset unchecks that section and copies its properties. Editing the shown fields clears stale calculations as before. Mass, reviewed CAD mass import and radiating area remain separate. Missing required values automatically reveal their manual section and focus the relevant input.

Saved custom assignments reopen with their editable fields shown; saved library or reviewed CAD assignments reopen with them hidden. Exact property values and provenance are preserved without a schema change. Search text and temporary visibility choices are display state, not physical inputs. Per-part field visibility is retained while switching components in-session; changing analysis treatment restores the corresponding property draft.

Data were checked on **2026-11-18** against primary sources. Each entry exposes a source link and its temperature/condition basis. Nine Cp entries use the published [NIST specific-heat fits](https://trc.nist.gov/cryogenics/materials/materialproperties.htm) evaluated at 293.15 K and rounded to 0.1 J/(kg K). The stored coefficients and the valid branch are retained in `material_library.js`; these curves are used only to establish the preset constant, not for temperature-dependent integration. The 7075 value is **960 J/(kg K) at 100 °C**, from [Kaiser Aluminum](https://online.kaiseraluminum.com/depot/PublicProductInformation/Document/1017/Kaiser_Aluminum_7075_Sheet_Coil_and_Plate.pdf); AD-96 is **880 at 100 °C**, from [CoorsTek](https://www2.coorstek.com/en/materials/alumina/). Neither is labeled as a room-temperature value. The NASA annealed titanium record does not state a Cp reference temperature, which is explicitly identified in the preset. Other manufacturer records retain their stated 21/23/25 °C conditions.

Finish values come from [NASA TFAWS 2023 slide 18](https://tfaws.nasa.gov/wp-content/uploads/TFAWS23-AT-4-Presentation.pdf), [NASA's Passive Thermal Control Engineering Guidebook §5.7](https://ntrs.nasa.gov/api/citations/20230013900/downloads/NASA%20Thermal%20Control%20Engineering%20Guidebook%20v4.pdf) and [AZ Technology's coating specifications](https://www.aztechnology.com/products-cat/1/paints-coatings). The anodize example is process dependent; coating presets record nominal values and their published tolerances. The solver retains constant Cp and constant optical properties. Presets do not certify a material for vacuum, outgassing or a mission temperature range.

Regression checks: `node tests/test_material_library.cjs` and `node tools/verify_material_library_workspace.cjs http://127.0.0.1:8773/ OUTPUT_FOLDER`. They check every preset, independently evaluate NIST coefficients, preserve mass/sources, test custom edits/search, run a real thermal worker, round-trip saved projects, switch per-part/assembly drafts and exercise native CAD mass in both assignment orders. New workspace packaging includes the versioned offline library asset.

**Load CAD…** now opens the file input directly through the same entry point as File import. Thermal setup shows the selected filename, progress, errors and cancellation. The shared handler supports both input/change notifications, deduplicates the upload, permits selecting the same file again and recovers a pending file on focus if a desktop webview omitted its usual event. A rejected file keeps the current article. JSON model/project files remain local browser imports. Reproduce actual chooser, event-recovery, whole-assembly run/display/export and legacy-project checks with `node tools/verify_assembly_workflow.cjs http://127.0.0.1:8773/`.

## Floating-window resizing

Drag any edge or corner of a floating window to shrink or stretch it. All seven panes support this, including Thermal setup/Properties. The opposite edge stays anchored, and dimensions are remembered through close/reopen, maximize/restore, dock/float and page reload. Changing the selected Properties section retains the chosen size. Windows stay inside the visible workspace, with a compact minimum of 240 × 160 pixels (reduced if the viewport is smaller).

The bottom-right resize handle is keyboard accessible: arrow keys change size by 10 pixels; hold Shift for 40-pixel steps. Escape or pointer cancellation restores the size at the start of the current drag. Maximize a window or float a docked pane before resizing it. Small thermal setup windows scroll their content so that fields and Run remain reachable; larger windows retain the fixed footer. Resizing changes only layout, preserving cameras, orbital controls, thermal assignments and playback.

Browser regression: `node tools/verify_floating_resize_workspace.cjs http://127.0.0.1:8773/ OUTPUT_FOLDER`. It uses actual pointer drags on every pane and all eight directions, checks compact controls, anchored edges, keyboard/cancellation, persistence and dock/maximize restoration, and compares inspector camera state/pixels at the restored dimensions. Playback continues during resizing with unchanged physical inputs.

After a successful thermal run, changing the physical orbit, custom position, Sun or simulation span automatically recalculates the history after a short pause in editing. Pending results are cleared immediately; changing materials, importing a model, invalid inputs or Cancel requires another explicit Run. Camera and timeline changes do not recalculate. The live average is mass-weighted across targets in advanced per-part mode; its rate is the mass-weighted sum of each target’s net heat / (mass × specific heat). The starting temperature remains the assigned initial condition, and temperatures retain thermal history rather than jumping to equilibrium at a new location.

## Repository and local files

The source repository is https://github.com/tobrian085/STRATA. Source, tests, the production pipeline and frozen independent validation evidence are versioned. Original CAD models remain local in CAD Files FOR DEVELOPMENT ONLY and are not distributed. Generated workspaces, temporary project copies, caches and portable third-party installations are not source files. Private-CAD tests skip when their fixtures are absent.

The saved GMAT evidence and reproduction instructions remain in spacecad/validation. tools/compare_gmat_year.cjs recomputes a comparison into work/gmat-comparison.json without changing frozen evidence; tools/fetch_horizons_sun.py can explicitly refresh the independent Sun fixtures. No project license has been selected.

## Cartesian J2 year-long validation

A fresh official NASA GMAT R2026a run of the 2026 reference year passes the inherited 60-second / zero-unmatched / one-percentage-point eclipse gate: all 5,337 intervals match, maximum entry error 0.964874 s, exit error 1.048808 s, and maximum daily fraction difference 0.000127194 (0.0127194 percentage points). Fifteen sampled Cartesian states differ by at most 0.556 km; this is a diagnostic rather than a preregistered state-error gate. Six extra seven-day GMAT cases cover equatorial, polar, retrograde, critical inclination, high orbit and nonzero RAAN/phase; sampled position differences are below 0.1 km.

This comparison uses GMAT degree 2/order 0 JGM2, a spherical Earth and a controlled point Sun. It is not arbitrary-mission, finite-disc eclipse or hardware/thermal qualification. Constants, remaining Earth-orientation approximations and the unchanged inherited thresholds are recorded in spacecad/validation/j2-2026/protocol.json. The raw script, console output, 5,337-event report, sampled states, hashes, all daily comparisons and a human report are retained there. The historical failed plane-only J2 comparison remains unchanged in the earlier validation files. Data → Validation opens the current report.

Reproduce with `node tools/validate_j2_gmat.cjs`; generated comparisons go to work, never into frozen inputs. Regression includes 1,000 Python/browser Cartesian states, force checks against an independently differentiated potential, year-long step halving, deterministic seeking/dense velocity, the original two-body gate and the fresh full-year GMAT gate. Temporary GMAT binaries/downloads are excluded from Git and removed after verification.

## Product identity and compatibility

STRATA stands for **Spacecraft Thermal, Radiation, & Attitude Testing Architecture**. Use `python -m strata` for command-line tasks. [Production pipeline](<STRATA Production Pipeline.pdf>) retains the original planning document unchanged.

New project exports use `.strata.json` and the `strata-project` identifier. Existing `spacecad-project` files, simulation setups, the `python -m spacecad` command, old launcher names, and saved window/theme preferences remain supported. The internal `spacecad` module and existing scientific report identifiers are retained for compatibility; the official product name is STRATA.
