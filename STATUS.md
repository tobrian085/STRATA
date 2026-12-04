# STRATA — project status

## Project status

Updated: 2026-11-17

## Agreed scope

Analyze imported CAD parts exposed to space environments, not only CubeSats. Prefer SolidWorks files to preserve assigned materials. Treat bulk materials and surface coatings as separate inputs. Begin with geometry, sunlight and shadows; expand physics through validated modules.

## Implemented

- Python package with no third-party installation required; a pinned MIT-licensed native reader is vendored with notices.
- Portable model package in meters with per-body materials, separate surface coefficients, and provenance.
- Static direct-solar exposure with sampled opaque self-shadowing.
- Synthetic two-panel demo, HTML geometry preview, and JSON results.
- One hundred seven automated Python tests and eighteen JavaScript suites covering exposure, native decoding, orbit/time propagation, manual/date-based Sun, eclipse schedules, independent cameras, saved-time CLI analysis, file exchange, UI behavior/themes, geometry and preservation.
- Standalone SLDPRT import command, saved-mesh geometry, material/configuration records, extracted preview, and an offline import report.
- Offline application with embedded decoded-geometry and orbit panels, adjustable altitude/inclination/RAAN/UTC epoch/starting angle, time playback and JSON save/load. A full geometry report remains available separately.
- Manual Sun placement by right ascension, declination and distance; part placement on the reference orbit or at custom Earth-centered X/Y/Z coordinates. Simulation readings report irradiance and spherical-Earth Sun-center-ray visibility; decoded geometry uses neutral inspection lighting.
- A visual 0..360-degree orbit-position slider below the scene, synchronized with the precise starting-angle field. It is disabled in custom-coordinate mode.
- Depth-tested solid CAD rendering with gentle-angle normal smoothing, preserved sharp creases and optional triangle lines. Canvas compatibility mode reduces seam artifacts when WebGL is unavailable; analysis mesh data is unchanged.
- Prototype exporter for the active saved SolidWorks part and its solid bodies.
- Local Git repository initialized; no commits or remotes configured.
- One current application with analytic circular propagation, play/pause/replay/reset, speed, duration, elapsed seconds, timeline, evolving UTC/state/lighting, paused save/load and legacy setup support. The static version and its archive have been removed at the user's request.
- File / Edit / View / Data menus with native CAD/project import, JSON exports and grouped settings in a separate Properties window. All six workspace panes minimize, maximize/restore, close and reopen through View; a getting-started message appears only when all are closed.
- Offline date-based Sun positioning from JPL approximate Earth/Moon-barycenter elements in fixed J2000 equatorial axes. New playback starts in date mode; legacy files stay manual. Manual parameters are retained across mode changes. The whole date-based run must stay in 1800..2049 UTC.

## Validation status

Python tests pass. Hand-computed plate areas and optical power match the demo. These are software/analytic checks, not a qualification or external validation of a space mission.

PowerShell exporter syntax checked. Local script execution policy prevents running script files here; no policy was changed. Exporter orientation/serialization test is provided but has not been executed as a script. The user confirmed SolidWorks is used on other computers and is not installed here. The primary local workflow is now the standalone native reader; the bridge is optional and still unverified against a live session.

Two real CAD test files are available in the user-designated CAD Files FOR DEVELOPMENT ONLY folder: Rocket (Model 1).SLDPRT (121,154 bytes) and Piston.SLDASM (346,996 bytes). Both have been imported using the native reader. This folder is the source for new and previous test models.

The original import diagnostic was deleted at the user's request.

Standalone native import now succeeds on the unmodified Rocket (Model 1).SLDPRT. Its SHA-256 remains bf15adc1ed9eccfafe8867b313014ed5bb0c88f0a3c317f36bbc8208800c0dd7. All 40 decoded blocks pass stored CRC checks, including empty streams. The saved mesh contains 748 triangles, 368 welded vertices, one connected shell, no boundary/nonmanifold edges, no inconsistent winding edges, and no duplicate faces. Decoded bounds are approximately 177.80 x 80.01 x 40.64 mm. Embedded Default-configuration metadata identifies Titanium Ti-8Mn, Annealed.

The native report displays the decoded mesh beside the saved CAD preview. The preview depicts a bracket-shaped part despite the source filename. This is an internal consistency check; independent CAD comparison is pending. Original B-rep geometry, configurations mapped to geometry, body material overrides, and face coatings are not reconstructed. Part material records are not silently assigned to the merged mesh.

The native import output is in this chat's outputs/rocket-native-import folder. No exposure calculation was run for this part during the native-reader milestone.

Independent Sun comparisons against 19 NASA/JPL Horizons vectors are now complete (details below). No GMAT, published hardware benchmark, or full orbital/eclipse qualification is complete.

Pipeline step 1 (circular orbit definition) and circular two-body time propagation are implemented, with approximate date-based Sun positioning. WGS84 constants and J2000-equatorial axes are explicit. First-order J2 node drift is implemented. Precision ephemerides, finite-disc eclipses, short-period/full J2 dynamics and attitude histories remain pending. Setup limits altitude to greater than zero and at most 1,000,000 km, inclination to 0..180 degrees, and RAAN/starting angle to 0..360 degrees.

The current assembly application is in this chat's outputs/piston-workspace folder; outputs/orbit-playback preserves the earlier Rocket dataset with the same UI. Start-Workspace.cmd starts the local native-import service and opens the app. Direct index.html supports embedded geometry and JSON exchange. Geometry and simulation have independent cameras. There is no model/setup autosave; Export project retains the active model and setup together. UI refresh preserves saved model/report/setup files.

Latest UI check: changing geometry rotation/zoom/wireframe leaves orbit values unchanged; changing altitude updates the period/speed while preserving the geometry camera. Both views render correctly together.

Sun-scene UI checks confirmed that rotating the Sun behind Earth blocks the center ray, moving the part around the orbit clears it, doubling distance reduces flux approximately fourfold, custom X/Y/Z positions update the scene, and a position inside Earth disables saving. Default scene is hypothetical Sun RA=45 degrees, declination=15 degrees, distance=1 AU. The epoch does not move this manual source.

Save scene setup includes manual placement settings and recomputed illumination; old orbit-only JSON remains loadable with a default-Sun message. Loading ignores stored derived illumination and recalculates from inputs. The optional analyze --scene command feeds direction and beam intensity into the sampled mesh-exposure engine. Body axes are parallel to inertial axes. Decoded geometry is an independent neutral inspection preview, not an exposure map. Earth masking represents only the Sun-center ray, not full/partial solar-disc eclipse fractions. Saved source model and earlier setup files are preserved.

Latest display/interaction checks: the orbit-position slider updates the exact angle and changes Sun-center-ray visibility; numeric angle edits, loading and resets synchronize back to the slider. Custom coordinates are protected while the slider is disabled. In the actual browser, WebGL solid mode removes the earlier triangle seams, while wireframe mode draws the mesh overlay. Display-mesh tests check coplanar continuity, gentle smoothing, sharp-corner preservation, depth testing, optional line drawing, and source-coordinate preservation. All 50 Python tests and the updated controller/renderer checks pass.

## Next work

1. Complete Stage 1's independent textbook/GMAT eclipse validation; J2 node drift now has analytic, cross-language and numerical node-trend checks. Eclipse results and beta-angle outputs now work with the existing center-ray model; add a conical/finite-disc model if accuracy requirements and comparison demand it.
2. Independently compare decoded dimensions and materials, and implement explicit configuration/body-to-mesh mapping. Recheck CAD Files FOR DEVELOPMENT ONLY for more models.
3. Broaden assembly profiles beyond the observed flat-assembly cache: nested instances, explicit display/configuration selection, general body/face appearances and external-reference handling.

License, distribution, and public repository remain undecided. Nothing has been published.

## Eclipse results and independent Earth camera, 2026-11-17

Eclipse results is a sixth workspace pane, available from View or the playback toolbar. It shows current Sun-center visibility, signed beta and critical beta magnitude, frozen-current-Sun per-orbit eclipse fraction/duration and sunlight duration, and totals over the selected timeline. Date-mode totals follow evolving simulation UTC. The event table lists UTC boundaries and durations, paginates at 50 rows, seeks to a selected interval and exports all intervals/assumptions as JSON. Run-boundary intervals are explicitly clipped; an eclipse still in progress at the end of the run does not invent an exit. Static custom coordinates retain current visibility but show no orbital schedule. The timeline's pale/dark blue strip shows sunlight and eclipse with the current-time marker.

Calculations preserve the existing finite Sun-center segment/spherical Earth shadow model. Fixed manual Sun intervals are analytic, including the slight finite-distance difference from a parallel-ray cylinder. Date-based scans use conservative angular bounds and adaptive 0.02 s cells, including millisecond Sun-time quantization. Numerical resolution is not physical accuracy, and shorter events may be unresolved. Cancellable background chunks keep long-run analysis responsive; physical setup and duration determine the cache. Playback/view changes reuse results. Invalid inputs and pending recalculation clear old totals and disable export. There is no finite-disc penumbra, J2, atmosphere or completed GMAT comparison.

Earth / part / Sun has a separate display-only quaternion camera with full turns about either axis, middle/Shift-drag pan, logarithmic wheel zoom with no application limits, arrow/+/- keyboard access and Home/double-click/Fit reset. Only rendering coordinates are clipped at extreme scales, so zoom remains reversible. Navigation works during playback and cannot write physical inputs, altitude, custom coordinates, Sun, attitude or clock. The CAD inspection camera remains independent. Browser testing also exposed cumulative window stacking above menus after many focus changes; window stacking is now bounded beneath the header menus.

All 90 Python tests and fifteen JavaScript suites pass. New tests include the textbook cylindrical limit, 12,000 independent ray/segment state comparisons, critical/grazing beta, phase invariance and clipped totals, nine date-based event comparisons with separate Python propagation/ephemeris geometry, leap dates/calendar rejection, a full-year scan, result pagination/export/cancellation and stale-job suppression. Camera checks include 5,000 mixed rotations and 40,000 zoom operations, inverse/full turns, orthonormality, pointer cancellation, finite drawing at extreme zoom and physical source preservation. Six-pane tests include 600 lifecycle cycles and menu stacking.

Isolated Chrome checks passed for actual eclipse-result download and event seeking, full horizontal/vertical camera turns, zoom beyond previous limits and reversal, camera gestures during running playback with unchanged physical inputs, custom-coordinate preservation, year-long date analysis/pagination, invalid-input clearing and the six-pane empty-state rule. No page exceptions were captured. Both generated workspaces were refreshed and their asset hashes, model identities and original CAD checksums verified. Preview: outputs/eclipse-results-workspace.png; verification.txt in each workspace records the checks. Stage 1 still needs J2 node drift and the external textbook/GMAT validation gate.

## Time playback validation, 2026-11-16

Current output: this chat's outputs/orbit-playback/index.html. The earlier static app and its source snapshot were initially preserved, then removed when the user retired that version. The current app is now the default build.

The clock uses anchored monotonic elapsed time rather than frame-by-frame orbit integration. Duration is at most 366 days and rate 0.1..10000. Playback stops at the endpoint; replay resets to zero. Scene edits reset time. Scrubbing pauses. Hidden tabs pause, and gaps longer than five seconds freeze at the last rendered time. Custom coordinates have no motion or velocity assignment. UTC is civil calendar arithmetic, omitting leap seconds; Sun and inertial orientation stay fixed.

All 64 Python tests and seven JavaScript suites pass. New checks include independent Cartesian RK4 gravity propagation (position tolerance 2 cm), 600 randomized invariant cases, repeatability after 5,000 revolutions, finite-difference velocity/acceleration, leap-year/century/year limits, 730 Python/JavaScript propagation comparisons, 20,000 randomized clock transitions, 20,000 pause/resume cycles, and frame-sampling invariance. Controller checks exercise speed continuity, stale animation callbacks, seeks, hidden tabs, long gaps, completion/replay, invalid inputs, custom-coordinate locks, legacy/transactional loading and saved-time analysis. Stress testing found and fixed an endpoint/seek running-state bug. Browser testing also found and fixed a focused elapsed-field reset inconsistency; versioned playback assets prevent stale controls after refresh.

Actual browser checks confirmed accelerated completion, elapsed-time seeking, pause/resume, moving part/UTC readouts, correct custom-mode locks/reset, and integrated WebGL CAD/orbit views. No browser console errors were captured. The final preview is saved as outputs/playback-preview.jpg. No external GMAT/ephemeris/eclipse qualification is claimed.

Earlier main-page simplification placed controls in dropdowns (outputs/playback-simplified.jpg). This has been superseded by the Options drawer below.

## Options drawer and date-based Sun, 2026-11-16

The main page now shows playback, UTC, timeline, CAD and scene. Options contains Simulation, View & results and Project groups with sub-options. Save/load/reset/report are under Project. Native dialog handles focus containment and Escape; backdrop/close buttons restore focus to Options. Validation messages are also inside the drawer. Edit start date reveals and focuses the orbit date field.

Sun mode is optional scene.sun_mode = date/manual; missing values retain manual semantics. scene.sun is a manual cache, not the computed ephemeris. Date mode recomputes from epoch UTC plus elapsed milliseconds and updates simulation direction/range/irradiance/Earth masking; saved-time CLI analysis uses that state. Geometry inspection is independent. Complete runs outside 1800-01-01 <= UTC < 2050-01-01 are rejected before playback or analysis. Date/manual switching and scene edits reset elapsed time consistently.

Model: JPL Table 1 fitted EMB Keplerian elements and J2000 obliquity, in fixed J2000 equatorial axes. UTC is a TDB proxy; EMB is an Earth-center proxy. No lunar correction, light-time, aberration, nutation, leap-second conversion or finite-disc eclipse modeling. Custom coordinates still have no assigned motion and playback stays disabled there.

Independent geometric Sun/Earth-center ICRF vectors from NASA/JPL Horizons cover 19 dates spanning 1800..2049, seasons, leap days and J2000. Frozen raw response and complete query provenance are in tests/fixtures/horizons_sun*. Maximum observed direction error is 19.134 arcseconds; maximum range error is 7,641.814 km. Test thresholds are 30 arcseconds and 12,000 km for the sampled cases, not a full-interval error guarantee. Added 600 randomized date cases, 1,019 Python/JS Sun-and-scene comparisons, coverage and calendar rejection, manual retention, legacy/transactional date-mode loading, CLI saved-time analysis and menu behavior tests. All 73 Python tests and nine JavaScript suites pass.

Actual browser checks confirm the drawer groups, date/manual selection, six-month Sun motion, Escape focus return, Edit start date, coverage warnings in the drawer and valid-input recovery. Final preview: outputs/orbit-sun-options.jpg. No precision eclipse or mission qualification is claimed.

## Static version retired

At the user's request, removed the old generated app, static source archive, static template/controller and their obsolete controller test. Migrated shared display styles to workspace.css. Workspace creation and refresh now always build the current app; the old --time flag remains a compatibility alias. Current model data, reports and saved setups are preserved, including support for loading older JSON. Tests cover default CLI builds, compatibility commands, current assets, refresh preservation and the position-slider behavior carried forward from the removed controller test. All 74 Python tests and eight JavaScript suites pass.

## Independent geometry inspection, 2026-11-17

Removed simulation lighting from the geometry viewer and WebGL shader, along with simulation-driven dimming and per-frame redraws. Both render paths use neutral camera-space studio light. Rotation, tilt, zoom, wireframe and reset remain local to inspection. Original source triangles and physics calculations are preserved; warnings and visible guidance distinguish inspection from simulation readings. Modified rendering assets use content-versioned URLs to prevent stale browser code.

All 74 Python tests and eight JavaScript suites pass. Controller regression checks require one inspection-viewer creation, no lighting API, unchanged camera values across playback/Sun/scene edits and no geometry opacity mutation on simulation errors. Browser WebGL screenshots are byte-identical across an Earth-blocked to clear-center-ray transition and with invalid altitude. Rotation/zoom visibly change the part while simulation UTC stays fixed. Preview: outputs/geometry-inspection-preview.jpg.

## Drag direction and themes, 2026-11-17

Reversed horizontal pointer-to-yaw mapping in the inspection viewer; rightward drag decreases yaw and leftward drag increases it. Vertical dragging is unchanged. Replaced colored workspace/drawer styles and both renderer palettes with grayscale. Options → View & results → Appearance offers System, Light and Dark. The head script applies the remembered theme before first paint; System follows device preference. Storage failures are tolerated. Theme changes redraw inspection and orbit views without resetting camera or advancing the simulation. Scene/analysis JSON is unchanged.

All 74 Python tests and nine JavaScript suites pass. Theme checks cover initialization, persistence, system changes, explicit overrides, blocked storage, invalid selections, monochrome palettes and camera/simulation preservation. Browser checks confirm an 80-pixel rightward drag changes yaw -35 to -75, Light persists through reload, and switching themes preserves the current camera and UTC. Screenshots: outputs/theme-light.jpg and outputs/theme-dark.jpg.

## Colored scene and native assembly, 2026-11-17

The user's newer color instruction supersedes the all-grayscale canvas choice above: the interface remains monochrome, Earth is blue, the Sun is warm yellow/orange, and supported native component colors survive both themes. Geometry still uses neutral inspection lighting and remains independent of simulation physics. Smoothing now respects component boundaries. Both WebGL and Canvas renderers receive explicit component colors; unknown appearances stay gray with a warning. Component colors are display-only and do not assign materials or surface coefficients.

Piston.SLDASM now imports locally, without SolidWorks or external part files. SHA-256 is e18cc416854a0e42b04a0f383217d0e406d77d31f26596c4551b3df6ff4715f7, unchanged. All 43 stream CRCs pass. The Default configuration's four component-local caches map through directory keys and matching modification stamps; saved rigid placements produce a 126.94 × 263.11 × 132.10 mm display-mesh enclosure. All mesh vertices fit the independently stored native assembly bounding box within 20 nm float-quantization tolerance; this is an internal consistency check, not an external CAD comparison.

Components: Clamp 3,750 triangles / blue; Piston Head 6,170 / red; Piston Pin 480 / yellow; Piston Rod 6,096 / green. Total: 16,496 triangles, 8,240 welded vertices, 200 face tables, four closed shells, no boundary/nonmanifold/inconsistent-winding edges or duplicate faces. RGB provenance is the component XML override for head/pin/rod; the clamp's blue is read from a complete, structurally bound single-body visual-property payload in DisplayLists. The pin may be occluded inside the head in the assembled view. Physics coefficients remain unassigned.

Support is deliberately limited to the observed complete, visible flat-assembly cache and one saved display state. Nested, flexible, virtual, hidden, suppressed, stale, simplified and assembly-feature profiles are rejected. General face/body appearance binding, textures, arbitrary configurations, editable features, mates and exact B-rep remain pending. Unsupported colors remain gray and are identified in the component legend and report. Historical source paths are never opened. No assembly exposure/thermal analysis was run.

The current application with the assembly is outputs/piston-workspace/index.html in this chat; outputs/orbit-playback retains the previous Rocket model and saved setups with the same updated UI. CLI workspace and import-cad accept supported .SLDASM and .SLDPRT files; import-sldprt remains a compatibility command. No second application branch was introduced.

All 84 Python tests and nine JavaScript suites pass. Assembly tests cover component reuse, rotated/translated and mirrored placements, corrected winding, complete cache coverage, CRCs, stale references, invalid state/configuration/transform/color records, unresolved-color fallback, appearance framing and appearance-independent physical calculations. Browser checks confirmed the real 16,496-triangle model in WebGL, colored Earth/Sun and component colors in Light/Dark, rotation/tilt and wireframe without console warnings/errors. Cropped inspection screenshots before/after orbit playback are byte-identical. Screenshots: outputs/piston-colors.jpg and outputs/piston-light.jpg. Independent CAD dimensional comparison remains pending.

## Engineering layout, free camera and timeline reset, 2026-11-17

Replaced the dashboard/right drawer with a compact engineering workspace: top Save/Load/report toolbar and model strip, docked left options/component outline, central geometry and Earth/Sun panels, bottom playback/timeline and status bar. Square controls, flat pane borders and denser text replace the large rounded cards. Desktop options are nonmodal and docked by default; Options toggles them. Under 1100px, the same options content uses a left modal drawer. Collapse/open triggers both viewports to resize without changing state. The simulation's visual starting-angle slider remains because it controls physical placement, not the inspection camera.

The geometry viewer now owns a normalized screen-space rotation quaternion. Both axes rotate without stops or Euler-pole jumps. Left-drag rotates; middle-drag/Shift-drag pans; wheel zooms; double-click/Fit resets. Keyboard arrows, +/- and Home provide alternatives. Geometry sliders were removed from Options and its camera state is no longer stored in DOM form controls. Neutral studio lighting, component colors and original analysis triangles remain independent of simulation state. WebGL and Canvas use the same camera and pan convention.

Reproduced the timeline failure in the actual browser before fixing it: End serialized a fractional period as 5676.97802852586 seconds, beyond the actual 5676.9780285258585-second bound, so validation disabled the slider. Reset re-enabled it but native mouse dragging remained unresponsive. The range now has fixed integer ticks 0..1,000,000; endpoints map to exact committed clock bounds and interior ticks map proportionally. The clock/save data retain elapsed seconds. Timeline input does not rewrite its own value, max or unchanged disabled state, and pointer-down pauses playback. The precise elapsed field is retained.

All 84 Python tests and nine JavaScript suites pass. Camera regressions include 5,000 mixed rotations, multiple pole crossings/full turns, orthonormality, reverse drags, pan, bounded zoom, cancellation, reset, keyboard, source preservation and color/theme independence. Timeline regressions cover fractional and short/long run endpoints, reset and immediate scrubbing, native drag-state preservation and the existing 20,000-operation clock checks. Docking/modal conversion, focus and Escape are covered in the options harness.

Actual browser checks passed: endpoint/reset/mouse drag immediately usable; a 2-second run at 10,000x completes, resets and scrubs without Play/Pause; a 190-degree vertical mouse drag passes the old tilt stop; left-panel hide/show resizes both viewports; only the simulation placement and timeline sliders remain. Inspection screenshots before/after 60x playback are byte-identical. Both themes render the colored assembly and Earth/Sun; no console warnings/errors captured. Screenshots: outputs/engineering-workspace.jpg and outputs/engineering-workspace-light.jpg. Native CAD files, source geometry and saved setup files were preserved.

## Full-orbit timeline and annual Sun context, 2026-11-17

Found the concrete stale-span case in the user's active app: altitude 10,000 km and starting angle 136.8 degrees, while run length was still the old 500 km orbit's 1.576938341257183 hours. Automatic one-orbit mode now tracks the newly computed period. The corrected 10,000 km period is 5.794356730529908 hours (05:47:39.684 displayed), independent of starting angle; a complete run returns to 136.8 degrees.

Requested ranges <=24 hours use one full period. Explicit ranges >24 hours retain their duration across phase and altitude changes. The application tracks intent independently of duration, so a high orbit taking more than a day still follows its period in one-orbit mode. Save/load retains intent via optional timeline_span (orbit or date-range). Legacy short runs are adjusted with a visible notice; elapsed time is preserved when it fits, otherwise limited to the new endpoint. Invalid loads remain transactional. The range control still uses integer ticks and exact clock endpoints, retaining the reset/drag fix.

Added an annual Earth–Sun context canvas below the local view: current UTC date, Earth position around a schematic Sun-centered reference orbit, projected north, approximate equinox/solstice directions, Earth–Sun distance, solar latitude, fixed 23.44-degree obliquity and hemisphere-tilt indication. It reuses the current simulation Sun vector and fixed J2000-to-ecliptic rotation; it does not introduce a second ephemeris. Manual positions are labeled hypothetical and do not show seasonal-date markers. Local spherical-Earth shading now includes the Sun's depth and geometric day/night terminator. Body sizes, annual radius and north-arrow length are schematic. Geometry inspection and analysis calculations are unchanged; Earth blocking remains a center-ray test, not a finite-disc eclipse model.

All 84 Python tests and ten JavaScript suites pass. Added requested-range cutoff/phase sweeps, altitude/period changes, high-orbit mode persistence, long-range save/load, invalid timeline modes and legacy short-run adjustment checks. Seasonal tests cover solstice/equinox quadrants, perihelion/aphelion range checks, 19 frozen independent Horizons vectors, model-date boundaries and leap day, manual labeling, source preservation and analytical illuminated-disc areas. Packaged UI tests also guard against corrupted UTF-8 degree symbols.

Actual browser checks confirmed the full period at 10,000 km, unchanged 136.8-degree angle after one complete orbit, <=24-hour normalization, two-day range preservation after changing phase to 275 degrees, and June-to-December movement when scrubbing 183 days through a 366-day run. Original altitude/phase/date and edge setting were restored after checks; elapsed time is zero. No console warnings/errors captured. Preview: outputs/orbit-seasonal-preview.jpg; seasonal checks: outputs/sun-season-june.jpg and outputs/sun-season-december.jpg. Both current workspaces were refreshed without changing source CAD, saved geometry or existing setup files.

## Requested-range editor and annual window, 2026-11-17

Fixed an input feedback bug introduced by automatic span normalization: each input event replaced the user's text with the effective period, making multi-digit ranges hard or impossible to type. The requested hours now remain untouched during input and ordinary scene edits; the actual timeline span is displayed separately. The <=24-hour one-orbit policy is retained. Save/load preserves optional requested_range_hours independently from actual playback duration and timeline_span. Explicit reset, Use one orbit and load can replace the field; invalid loads remain transactional.

Moved annual context from its fixed inset into a separate nonmodal movable/resizable window. Header controls minimize, maximize/restore and close it. Minimizing creates a compact tab at the top of the workspace with restore and close actions. View > Annual Earth–Sun context reopens a closed/minimized window. File and Edit menus route to existing save/load/report and reset actions; View also opens setup and resets annual window layout. Native details menus support outside-click dismissal and Escape without also closing setup. Visibility state is remembered locally with graceful storage-failure fallback; size/position are kept during in-session minimize/restore. Native resizing pins the left/top corner, avoiding a moving-edge bug from the default right anchor. Annual labels/chart scale up in a larger window.

Added windows.js as the fourteenth packaged UI asset. Display-only window notifications and canvas ResizeObservers redraw cached scene data without changing clock/camera/physics. Closed or minimized annual canvases return before drawing because they have zero visible size. Both current workspaces have been refreshed; source CAD, geometry and saved setup files are unchanged.

All 84 Python tests and eleven JavaScript suites pass. Range regressions type empty/intermediate/multi-digit/decimal values, check that input value writes do not occur, retain short requests across scene edits, and round-trip requested hours. Window tests cover minimize/restore/close/reopen, maximize/restore, bounded drag/cancel, stable native resize anchors, layout reset, menu commands/Escape, 100 lifecycle cycles, remembered visibility and blocked storage. Controller checks confirm window events preserve live playback and simulation state.

Actual browser checks: typed 48.5 hours one key at a time and obtained a 2-day/30-minute span; entered 2 hours and kept that visible while the timeline remained one full orbit; minimized to the top bar, closed from the bar and reopened from View; maximized and restored; resized with the left edge held fixed; dragged the window; and continued 1000x playback through minimize/restore. No console warnings/errors captured. Original altitude 10,000 km, epoch 2026-11-17 00:04 UTC, starting angle 0, requested hours, 1000x speed and edge display were restored; playback is paused at zero. Previews: outputs/annual-window-preview.jpg, outputs/annual-minimized.jpg and outputs/annual-maximized.jpg.

## File exchange and all-pane workspace, 2026-11-17

File now imports supported native SolidWorks parts/assemblies, exported projects, decoded-model JSON and simulation setups. Export project saves model geometry, component colors/material metadata, inspection and simulation setup together as versioned JSON; decoded-model and simulation-only exports are also available. These exports do not reconstruct editable SolidWorks or STEP geometry. Imported models remain in memory until exported. Validation precedes model/setup replacement, failed imports retain the active model, and successful swaps release the old viewer's listeners and rendering resources. Model labels, components, dimensions and the current-model report update after import. Native CAD import uses the existing standalone reader through a loopback-only Python service; SolidWorks is not required. Generated Start-Workspace.cmd opens that service on an available local port and launches the browser. Direct HTML continues to support the embedded model and JSON exchange. Requests have origin/host, filename, size and concurrency checks; temporary uploads do not overwrite source models. Limits: 64 MiB per file and 250,000 triangles.

Removed the Options tab/dock. Edit provides orbit/part, Sun and playback settings; View provides components, readings, assumptions and appearance in a movable Properties window. All five panes—geometry, environment, playback, annual context and properties—can minimize, maximize/restore, close and reopen through View. Minimized tabs sit at the top; View can restore default layout. Visibility persists with a blocked-storage fallback and migration from annual-only state. Only when all five are closed does the workspace show “To get started, open a window from View” and the File import hint. Importing a model from that state opens geometry. Pane actions retain model data, camera and running simulation state.

All 90 Python tests and twelve JavaScript suites pass. New checks cover the local native-import service, file/model/project validation and round trips, invalid-load preservation, report escaping, all-pane persistence/layout and 500 window lifecycle cycles. Isolated Chrome end-to-end tests used the actual local service and WebGL: native Rocket and Piston imports, a real exported-project download and reimport, invalid CAD/project preservation, all five minimize/close/reopen controls, the exact empty-state condition, requested-range typing and playback continuity during window changes. No page exceptions were captured. Both generated workspaces have matching asset hashes, model identities and unchanged original CAD checksums. Previews: outputs/workspace-file-menu.png, outputs/workspace-import-export.png and outputs/workspace-all-closed.png. Current verification notes are included in each workspace's verification.txt.

## Analysis tools menu and Sun start-date visibility, 2026-11-17

Added Analysis tools immediately after View, containing Eclipse results, Simulation readings and Assumptions & limits. View retains display/layout, components and appearance controls. Closing Eclipse results returns focus to its Analysis tools menu. Sun positioning now places a bordered simulation start-UTC readout and prominent full-width Change start date & time button above the ephemeris details. The existing shortcut still opens and focuses the single shared orbit epoch field. The readout shows the committed simulation start, not the advancing playback date.

Validation: four workspace-packaging tests and the existing window, settings and playback-controller JavaScript suites passed. Isolated Chrome verified all moved menu commands, Eclipse close/focus, the prominent date action, shared epoch editing, start-date stability during playback and Escape dismissal with no page exceptions. Both runnable workspaces were refreshed. Previews: outputs/analysis-tools-menu.png and outputs/sun-positioning-start-date.png.

## J2 node drift, explicit end date and Data range report, 2026-11-17

Renamed Analysis tools to Data. Added Earth flattening (J2), Simulation dates and a date-range report entry. The report action is visibly disabled without a valid end date, and disabled routes/exports cannot reopen stale results. Sun positioning's prominent start-date control remains intact.

New workspaces enable an optional first-order secular J2 plane-precession model, using J2=1.08262668e-3 and the existing Earth constants. Old setups without the flag preserve two-body behavior. Python/JS propagation, velocity, CLI saved-time exposure, orbit drawing, current beta, eclipse schedules and range data use the same epoch-based drift. The model keeps circular radius/inclination and Kepler phase rate, and includes the velocity derivative of plane rotation. Polar nodes have zero drift; no node rotation is assigned to undefined equatorial nodes. Short-period/apsidal/mean-motion J2 effects and an oblate-Earth shadow are not implemented. This is not a full Cartesian J2 propagator.

An explicit optional end UTC uses the exact start/end duration, superseding one-orbit normalization even below one day. Blank/cleared end restores the existing hours/orbit policy. End must follow start by at most 366 days and the entire interval must fit the chosen Sun date bounds. Saved setups/projects retain end_date_utc and end-date span mode; inconsistent end/duration files are rejected transactionally. Invalid/cleared dates cancel old jobs and clear previous range data.

The range report uses the existing Properties window. It includes sunlight/eclipse totals, all clipped eclipse events, interval extremes, reference phase cycles, mean-plane RAAN/node drift, start/end Cartesian states, sampled beta/distance/irradiance/speed extrema, time-mean direct beam and incident beam energy per normal area. Cancellable background scans preserve UI interaction. JSON contains all data and assumptions; CSV contains the sampled history. Both exact endpoints are included, with at most 20,001 samples. Sunlight energy integrates linearly interpolated unoccluded flux only over the computed sunlight intervals. Extrema and energy remain sampled approximations. These are beam quantities, not CAD absorbed heat, electrical power or temperature. Static custom locations can report illumination over time without claiming orbital motion.

Validation: 98 Python tests and eighteen JavaScript suites passed. New physics checks include the published 7000 km Sun-synchronous node-rate example, independent five-day full-force J2 Cartesian RK4 with a predeclared 2% node-trend tolerance, 1,000 Python/JS propagated states, velocity derivatives, sign/polar/equatorial/disabled behavior and independent precessing-plane eclipse-boundary checks. Range tests cover exact short/leap/year spans, endpoint/totals consistency, irradiance integration with analytic static lit/blocked cases, stale schedule rejection, CSV/JSON, model identity and job cancellation. CLI rejects inconsistent saved end dates.

Isolated Chrome passed Data menu/J2 focus and toggle, no-end gray/disabled state, a one-hour exact run, actual report/CSV/setup downloads and save/load, invalid/cleared dates, leap day and ephemeris bounds. A full 366-day J2 run produced 20,001 samples and 5,325 eclipse intervals. Camera navigation during live playback retained physical inputs and the selected end. No page exceptions were captured. Both source CAD hashes remain unchanged. Previews: outputs/data-date-range-report.png and outputs/data-menu-j2.png. Full-year GMAT event comparison remains pending.

## New-part import regression and spacex fixture, 2026-11-17

Reproduced the reported failure on Downloads/spacex.SLDPRT (3,645,259 bytes). The reader incorrectly required the first header word to equal the identifier in the original Rocket fixture. The supported container uses an opaque per-file identifier followed by the big-endian version word. Recognition now validates the version, named-stream structure, resource bounds, CRCs and saved display layout without assuming a constant file identifier. Version, CRC and malformed-container rejection remain covered by regression tests. Format reference: cadmpeg SLDPRT specification section 1.1, already attributed in THIRD_PARTY_NOTICES.md.

The new part also contains 96 exactly repeated-vertex zero-area display triangles. These are explicitly omitted after strip winding is decoded; unused vertices are pruned before welding. Nonzero-area triangle positions remain unchanged. Other degeneracy and distinct-vertex weld collapse still fail import. The model records raw and omitted counts and includes a cleanup warning. Dynamic current-model reports now show cleanup and topology counts, including zero-valued defects.

The unchanged spacex fixture decodes 25,350 usable triangles, 12,683 welded vertices, 192 tables and 42 checksum-verified streams, with bounds approximately 3608.432 x 4365.000 x 3608.432 mm. There are two connected shells, 16 open boundary edges, no nonmanifold edges, no inconsistent winding and no duplicate faces. This is saved display geometry, not exact B-rep or a qualified watertight solid. The source checksum is 419cb61ddb2166efdea09e09bf8cd2a9c2f77ebc33d5ae59ff58b0d8a09624bb. A byte-identical private fixture is retained in the designated CAD folder; the Downloads file is unchanged.

Validation: 107 Python tests and eighteen JavaScript suites pass. New cases cover variable identifiers, bad versions and marker-only junk, CRC rejection, zero-area strip triangles and orphan bounds, all-degenerate input, distinct-point collapse and collinear rejection, the actual private fixture and HTTP import. Isolated Chrome passed actual Downloads-file selection through File → Import file, WebGL rendering, dimensions and model-report counts, Rocket and colored Piston reimports, exported-project round trip, repeated same-file import, corrupted-checksum rejection with active-model preservation, and unchanged orbit/J2/start/end/Sun settings. No page exceptions or WebGL errors were captured. Previews: outputs/spacex-imported-workspace.png and outputs/spacex-model-report.html.


2026-11-17 · Thermal screening and external eclipse evidence

Added Data → Thermal setup, a separate live simulated-geometry thermal pane, explicit component material/mass/Cp/surface provenance, BVH sampled solar shadowing, transient energy storage/radiation, optional coarse Earth IR/albedo, deterministic seeking and result export. Decoded inspection stays neutral and independent. No FEM or hardware thermal qualification.

Executed official NASA GMAT R2026a across 365 days: 5,554 matched two-body events, entry/exit <0.12 s; 54 textbook fraction cases pass the predeclared one-percentage-point tolerance. Raw evidence, scripts, protocol and hashes are packaged. Full-force J2 comparison fails (5,337 vs 5,315 events; max daily difference 15.68 percentage points). Full Stage 1 precision annual timing gate remains open for J2 fidelity.


2026-11-17 · Docking workspace

Simulated geometry replaces decoded inspection as the default left pane. View can open the independent decoded inspector when needed; CAD imports reveal the simulated part. All seven panes support left/right/top/bottom docking, grouped tabs, floating windows, keyboard placement, snap previews, cancel/restore and persisted layouts. Prior visibility settings migrate to the new default. Layout operations remain independent of cameras, material results, orbital state and playback. Added real-pointer browser checks for snapping, tab selection, cancellation, persistence, playback continuity, imports and a compact viewport; retained the thermal/material/native-import regression checks.


2026-11-17 · Reviewed saved CAD mass

Native import preserves observed configuration mass-cache records in source metadata and inspection JSON. Thermal setup copies a reviewed whole-part value into mass after explicit unit confirmation, with traceable conversion to kg. Default assignment remains disabled; assembly totals cannot supply individual component masses. Rocket and spacex records are detected without altering source CAD; Piston has no record available through this path. Cache freshness, overrides, hidden bodies and configuration/body correspondence remain for review. Passed: 114 Python tests, 21 JavaScript suites and actual native-import/browser mass-to-thermal/project checks.


2026-11-17 · Thermal setup redesign

Replaced the long mixed form and hidden import disclosures with Material & mass, Surface and Conditions pages. Material selection is always visible, with a manual-entry option and explicit empty-record message. CAD material preview/apply and saved-mass controls are inline. Component selection and Run/Cancel/Export remain visible; page changes preserve edits, thermal results and physical state. Browser checks cover actual CAD assignment, manual empty states, component/page persistence, keyboard tabs, compact layout and clear/reset. No thermal physics or native-reader behavior changed.


2026-11-17 · Whole-assembly workflow and reliable Load CAD

Load CAD uses a direct shared picker entry, input/change deduplication and focus recovery, with visible in-panel loading/success/error/cancel feedback. Actual filechooser tests load Rocket, capsule, Piston and JSON projects, including repeat selection and missing-event recovery. New native assemblies default to one whole-assembly thermal target, with total mass/effective properties and no part picker. Advanced per-part treatment remains optional; old saved projects retain their inputs. Original CAD geometry/colors, cameras, orbital inputs and model identity remain intact. Whole-assembly physics/export/display and legacy scope compatibility are tested; the zero-radiation heat-capacity step now uses its exact linear solution. Passed: 114 Python tests, 22 JavaScript suites, and actual chooser/UI/thermal/docking regressions. Full-force J2 precision validation remains outside the existing passed two-body eclipse gate.

2026-11-17 · Visible thermal execution and orbit-linked readings

Run now shows preparation/progress/completion or routes missing/invalid inputs to their setup page and field. Background-worker startup failure falls back to the identical solver in scheduled local chunks, with cancellation and stale-completion rejection. Simulated geometry displays shared-clock UTC, position, sunlight/shadow and incident beam before calculation, then calculated temperature and absorbed sunlight at that same time. Play orbit uses the existing playback clock; Run preserves the selected position. Temperatures integrate from the epoch and retain history across deterministic seeks. The shared scene-at-time function drives both the orbit display and thermal forcing. No physical material defaults, camera coupling, native-reader changes or new fidelity claims. Passed: 114 Python tests, 23 JavaScript suites, plus actual-browser thermal execution/fallback, assembly import, saved-mass, setup and docking regressions.

2026-11-17 · Independent thermal and rendered-color checks

Added synthetic analytic heating/doubled-mass/cooling/equilibrium/Sun cases and a separately coded finite-ray eclipse/RK4 orbital reference. Actual-browser checks follow worker history through timeline values, table, GPU component colors and rendered pixels, with native Piston whole-assembly/per-part assignments, color clamps, light/dark themes, camera shading and Canvas fallback. A 0.426 K cooling discrepancy prompted tighter local integration tolerances (0.0002 K + 1e−6 relative), preserving positive implicit steps and energy closure. Cooling maximum error is now 0.0744 K and the orbital reference error 0.0591 K for these fixtures. Color checks use an independent Celsius/RGB oracle; geometric brightness shading is accounted for. Passed: 114 Python tests and 25 JavaScript suites, plus actual-worker/browser color and orbit/fallback regressions. Physical qualification, local surface gradients and the unresolved full-J2 timing gate remain outside these implementation checks.

2026-11-18 · Searchable material and finish libraries

Added 15 sourced bulk-material Cp presets and 8 independent surface-finish presets. Dropdown selection fills editable thermal properties and versioned references immediately; search preserves the current assignment and results. Reference temperatures and source links are shown, including 100 °C manufacturer values and the titanium record's unstated reference temperature. Manual overrides become Custom; project loads reconstruct matching choices without changing saved values. Actual mass, CAD mass provenance, area, initial conditions, geometry, cameras and orbit remain separate. Whole-assembly and advanced per-part drafts retain their choices. No inferred mass, temperature-dependent Cp model or new physical-qualification claim. Passed: 114 Python tests, 26 JavaScript suites, and actual-browser preset/worker/export/project/native-mass/setup/assembly regressions.

2026-11-18 · Manual-only material fields

The Material dropdown now offers Enter manually and the library entries. Assigned material name and specific heat appear only in manual mode; library selection retains their underlying values for calculation/export and shows the preset summary. Switching to manual preserves the current values for editing. The actual-browser library regression checks initial/manual/library visibility, every preset, saved projects, per-part/scope changes and CAD assignments, including successful thermal runs with the fields hidden.

2026-11-18 · Combined material selection

Merged manual entry, library choices and saved CAD records into one searchable dropdown. The duplicate CAD dropdown is removed; CAD review/apply appears only for a selected saved record, and pending CAD choices block Run. Name/Cp inputs appear only in manual mode. Saved library/CAD assignments and manual overrides restore their correct mode, while mass and provenance remain intact. Browser checks passed for all presets, CAD preview/apply, mode and project round trips, per-part/scope changes, thermal execution, native mass and compact setup layout.

2026-11-18 · Combined material and surface tab

Merged the former Material & mass and Surface tabs into Material & surface. Material and finish selection, optical values, area, mass and references share one scrollable page; Conditions remains separate. Manual-only name/Cp fields and saved assignments are retained. Updated keyboard tab navigation, missing-optical-input routing and browser workflows for the two-tab layout.

2026-11-18 · Searchable thermal controls and manual checkboxes

Replaced the search-plus-select pairs with accessible filtered comboboxes for material and finish. Manual entry is a checkbox per section; related numeric/name/reference inputs show only when checked. Visibility toggles preserve values and calculated histories; preset selection fills properties and closes manual entry. Focus opens all choices, typing filters nonmatches, and keyboard/pointer selection plus Escape/Tab/outside dismissal are supported. Missing inputs reveal the appropriate manual section. Source/mass provenance, CAD review, per-part values and project loading are preserved. Passed 114 Python tests, 26 JavaScript suites and actual-browser search/manual/preset/worker/project/native-mass/assembly regressions.

2026-11-18 · Reliable floating-window resize

Replaced the tiny native-only resize grip with eight explicit edge/corner handles on all seven floating panes. Opposite edges stay anchored; viewport/minimum bounds are consistent, and dimensions persist through window actions, Properties sections and reload. Added keyboard sizing and exact Escape/pointer cancellation. Small Properties windows scroll thermal controls; narrow title bars wrap controls within the frame. Docked/maximized handles are disabled. Passed 114 Python tests, 26 JavaScript suites, docking/thermal browser regressions and actual seven-pane/eight-direction resize checks, including restored inspector pixels/camera and uninterrupted playback with unchanged physical inputs.

2026-11-18 · Location-linked live average temperature

After a successful thermal run, physical location, Sun and simulation-span edits now clear stale data and automatically recalculate the reviewed history after editing settles. Material/model changes, invalid inputs and Cancel require an explicit Run. The simulated geometry displays the current average, heating/cooling rate and change since start; advanced per-part averages are mass-weighted. Timeline seeking/playback still samples the integrated history without recalculation; camera and window actions remain independent. The initial temperature is an initial condition, not a location-derived equilibrium. No thermal physics or source CAD changed. Passed 114 Python tests, 27 JavaScript suites, actual-browser location/edit/cancel/playback checks, existing thermal worker/fallback checks and 60 rendered color samples across 33 states.

2026-11-18 · Dates together in Orbit & part

Moved the optional end date directly below the start date/time, with its clear action, feedback and report shortcut. Date menu and playback links open Orbit & part. The date interval, report availability and saved setup behavior are unchanged.

2026-11-24 · Repository preparation and workspace cleanup

Prepared the current source, tests, production pipeline and frozen GMAT evidence for the existing private GitHub repository toBrian085/Deep-Space-CAD. Original CAD and generated workspaces remain local. Preserved byte-for-byte evidence with Git attributes and retained standalone Sun-fixture and GMAT-comparison utilities before removing redundant staged copies. Project physics and UI are unchanged.

2026-11-24 · Cartesian J2 and completed reference-year gate

Replaced the plane-only approximation with deterministic Cartesian central-gravity/J2 propagation, short-period motion, evolving osculating elements and an Earth pole with precession/nutation. Initial velocity is the osculating circular value. Shared states drive eclipse scans, date-range reports, live Sun/thermal forcing and the osculating display guide. Preserved legacy two-body behavior, independent cameras, epoch-based seeking and explicit material requirements.

Executed a fresh official NASA GMAT R2026a reference over all 2026: 5,337 matched eclipse intervals, no extras/misses; maximum entry 0.964874 s, exit 1.048808 s; maximum daily fraction difference 0.000127194. Passed the unchanged original 60-second / no-unmatched / one-percentage-point thresholds. Six additional seven-day cases and 15 annual state diagnostics are retained, with raw reports/scripts/console/provenance/hashes under validation/j2-2026. The earlier failed node-only result remains historical. Qualification is limited to recorded reference conditions; higher harmonics, drag, finite-disc eclipses and thermal hardware validation remain open.

Verified: 115 Python tests, 29 JavaScript suites, actual-browser year scan and state comparison, date-range export, J2 thermal worker and playback, worker fallbacks and 60 rendered temperature-color samples. Original CAD and saved geometry hashes are unchanged. GitHub upload and temporary-runtime cleanup follow these checks.

2026-12-03 · Official STRATA identity

Renamed the product to STRATA — Spacecraft Thermal, Radiation, & Attitude Testing Architecture. Updated the application, report generators, exports, command-line entry point, launchers and current documentation; retained legacy commands, files and browser preferences. The local project folder and planning-PDF filename use STRATA. Original CAD and frozen validation inputs remain unchanged.

Renamed the existing private GitHub repository to tobrian085/STRATA, updated its description and the local origin, and refreshed current repository links. Repository history and access remain intact. Branding verification passed all 115 Python tests and 29 JavaScript suites, actual project export and legacy-project compatibility checks. Temporary verification builds were removed.
