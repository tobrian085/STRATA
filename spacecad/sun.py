"""Manual or date-based Sun/part scene in J2000-equatorial coordinates.

AU: IAU 2012 B2, https://www.iau.org/static/resolutions/IAU2012_English.pdf
Reference irradiance: https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science
Sun radius: https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html

The occultation check is for a ray to the Sun's center, not a finite-disc eclipse.
"""
import math

from .core import number
from .orbit import EARTH_RADIUS_KM, circular_orbit

AU_KM = 149597870.7
SUN_RADIUS_KM = 695700.0
SOLAR_IRRADIANCE_AT_1_AU = 1361.0
DEFAULT_SCENE = {
    "part_mode": "orbit",
    "part_position_km": [6878.137, 0.0, 0.0],
    "sun": {"right_ascension_deg": 45.0, "declination_deg": 15.0, "distance_au": 1.0},
}


def validate_scene(config):
    if not isinstance(config, dict) or set(config) not in (set(DEFAULT_SCENE), set(DEFAULT_SCENE) | {"sun_mode"}):
        raise ValueError("Scene must contain part_mode, part_position_km and sun.")
    if config.get("sun_mode", "manual") not in ("manual", "date"):
        raise ValueError("Sun mode must be manual or date.")
    if config["part_mode"] not in ("orbit", "cartesian"):
        raise ValueError("Part location must use orbit or cartesian mode.")
    position = config["part_position_km"]
    if (not isinstance(position, (list, tuple)) or len(position) != 3 or
            not all(number(x) and abs(x) <= 1e12 for x in position)):
        raise ValueError("Part X/Y/Z must be finite km coordinates within ±1e12 km.")
    sun = config["sun"]
    fields = {"right_ascension_deg": (0, 360), "declination_deg": (-90, 90), "distance_au": (0.01, 1000)}
    if not isinstance(sun, dict) or set(sun) != set(fields):
        raise ValueError("Sun requires right ascension, declination and distance in AU.")
    clean = {}
    for name, (lo, hi) in fields.items():
        value = sun[name]
        if not number(value) or not lo <= value <= hi:
            raise ValueError(f"Sun {name} must be finite and in {lo}..{hi}.")
        clean[name] = float(value % 360 if name == "right_ascension_deg" else value)
    result = {"part_mode": config["part_mode"], "part_position_km": list(position), "sun": clean}
    if "sun_mode" in config:
        result["sun_mode"] = config["sun_mode"]
    return result


def solar_scene(orbit_config, scene_config, time_utc=None):
    orbit = circular_orbit(orbit_config)
    scene = validate_scene(scene_config)
    part = orbit["initial_position_km"] if scene["part_mode"] == "orbit" else scene["part_position_km"]
    part_radius = math.hypot(*part)
    if part_radius <= EARTH_RADIUS_KM:
        raise ValueError("The part reference point must be outside the Earth reference sphere.")
    sun = scene["sun"]
    ephemeris = None
    if scene.get("sun_mode") == "date":
        from .ephemeris import sun_at_utc
        ephemeris = sun_at_utc(time_utc or orbit["orbit"]["epoch_utc"])
        sun = ephemeris
    ra, dec = math.radians(sun["right_ascension_deg"]), math.radians(sun["declination_deg"])
    radius = sun["distance_au"] * AU_KM
    sun_position = [radius*math.cos(dec)*math.cos(ra), radius*math.cos(dec)*math.sin(ra), radius*math.sin(dec)]
    delta = [s-p for s, p in zip(sun_position, part)]
    distance = math.hypot(*delta)
    if distance <= SUN_RADIUS_KM:
        raise ValueError("The part reference point must be outside the Sun.")
    direction = [x/distance for x in delta]
    # Closest point on the finite segment part -> Sun center. Avoid infinite-line false positives.
    along = max(0.0, min(distance, -sum(p*d for p, d in zip(part, direction))))
    closest = [p+along*d for p, d in zip(part, direction)]
    blocked = math.hypot(*closest) <= EARTH_RADIUS_KM
    flux = SOLAR_IRRADIANCE_AT_1_AU * (AU_KM/distance)**2
    warnings = [
        "Manual Sun scenario; the UTC date does not select or move the Sun. No ephemeris is used.",
        "Earth visibility checks only the ray to the Sun center; finite-disc eclipses and penumbra are not modeled.",
        "CAD body axes are fixed parallel to the J2000 inertial axes; camera controls do not change physical attitude.",
        "Decoded geometry uses neutral inspection lighting; simulated irradiance and Earth masking are reported separately.",
        "The Sun icon is a direction cue; its displayed distance and size are schematic.",
    ]
    if ephemeris:
        warnings[0] = ("Date-based geometric Sun: JPL approximate Earth/Moon-barycenter elements in J2000 axes, "
                       "1800–2049. EMB is an Earth-center proxy; UTC approximates TDB. "
                       "No lunar, light-time, aberration or leap-second correction.")
    if scene["part_mode"] == "cartesian":
        warnings.append("Custom location has no assigned velocity. The circular orbit is retained only as a reference.")
    if distance < 0.5*AU_KM:
        warnings.append("Close-Sun scenario: finite-source effects can be significant; the center-ray approximation is coarse.")
    result = {
        "scene": scene, "part_position_km": list(part), "part_radius_km": part_radius,
        "sun_position_km": sun_position, "part_sun_distance_km": distance,
        "sun_direction_body": direction, "earth_blocks_sun_center": blocked,
        "unoccluded_irradiance_w_m2": flux, "direct_irradiance_w_m2": 0.0 if blocked else flux,
        "body_axes": "Fixed parallel to J2000-equatorial inertial axes",
        "warnings": warnings,
    }
    if ephemeris:
        result["sun_ephemeris"] = ephemeris
    return result


def solar_scene_at_time(orbit_config, scene_config, elapsed_s):
    from .dynamics import state_at_time
    state = state_at_time(orbit_config, elapsed_s)
    light = solar_scene({**orbit_config, "argument_of_latitude_deg": state["argument_of_latitude_deg"], "raan_deg": state["raan_deg"]}, scene_config,
                        time_utc=state["time_utc"])
    light.update({"elapsed_s": state["elapsed_s"], "time_utc": state["time_utc"]})
    return light


def validate_scene_interval(orbit_config, scene_config, duration_s):
    if validate_scene(scene_config).get("sun_mode") == "date":
        from .dynamics import state_at_time
        from .ephemeris import sun_at_utc
        for elapsed in (0, duration_s):
            sun_at_utc(state_at_time(orbit_config, elapsed)["time_utc"])


def analyze_scene(model, orbit_config, scene_config, samples=6, elapsed_s=0.0):
    from .core import analyze
    scene = solar_scene_at_time(orbit_config, scene_config, elapsed_s)
    result = analyze(model, scene["sun_direction_body"], scene["direct_irradiance_w_m2"], samples)
    if scene["earth_blocks_sun_center"]:
        for component in result["components"]:
            component["triangle_lit_fraction"] = [0.0] * len(component["triangle_lit_fraction"])
            component["lit_projected_area_m2"] = 0.0
    result["scene"] = scene
    result["warnings"].extend(scene["warnings"])
    return result
