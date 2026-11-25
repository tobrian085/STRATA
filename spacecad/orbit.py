"""Circular Earth-orbit definition and initial inertial state, in km and s.

WGS84 constants: https://earth-info.nga.mil/?action=wgs84&dir=wgs84
Element-to-state convention:
https://docs.poliastro.space/en/stable/autoapi/poliastro/core/elements/

The epoch labels the initial state. This module does not propagate an orbit.
"""
from datetime import datetime, timezone
import math
import re

EARTH_RADIUS_KM = 6378.137
EARTH_MU_KM3_S2 = 398600.4418
EARTH_J2 = 1.08262668e-3
FRAME = "J2000-equatorial"
DEFAULT_ORBIT = {
    "altitude_km": 500.0,
    "inclination_deg": 51.6,
    "raan_deg": 0.0,
    "argument_of_latitude_deg": 0.0,
    "epoch_utc": "2026-11-16T00:00:00Z",
}


def validate_orbit(config):
    if not isinstance(config, dict):
        raise ValueError("Orbit settings must be an object.")
    if set(config) - {"j2"} != set(DEFAULT_ORBIT):
        raise ValueError("Orbit settings must contain altitude, inclination, RAAN, starting angle and UTC epoch.")
    result = {}
    if "j2" in config:
        if not isinstance(config["j2"], bool):
            raise ValueError("J2 must be enabled or disabled.")
        result["j2"] = config["j2"]
    limits = {
        "altitude_km": (0, 1_000_000),
        "inclination_deg": (0, 180),
        "raan_deg": (0, 360),
        "argument_of_latitude_deg": (0, 360),
    }
    for name, (lower, upper) in limits.items():
        value = config[name]
        if (not isinstance(value, (int, float)) or isinstance(value, bool) or
                not math.isfinite(value) or not lower <= value <= upper or
                (name == "altitude_km" and value <= 0)):
            raise ValueError(f"{name} must be finite and in {lower}..{upper}" +
                             (" (altitude must be positive)." if name == "altitude_km" else "."))
        result[name] = float(value % 360 if name in ("raan_deg", "argument_of_latitude_deg") else value)
    epoch = config["epoch_utc"]
    if (not isinstance(epoch, str) or
            not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|\+00:00)", epoch)):
        raise ValueError("Epoch must be an ISO date/time with an explicit UTC offset.")
    try:
        date = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
        if date.tzinfo is None or date.utcoffset().total_seconds() != 0:
            raise ValueError()
        if date.microsecond:
            raise ValueError()
    except (ValueError, OverflowError):
        raise ValueError("Epoch must be a whole-second UTC date/time, for example 2026-11-16T00:00:00Z.") from None
    result["epoch_utc"] = date.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    return result


def nodal_rate(config):
    """First-order secular J2 node rate, rad/s; zero for an undefined equatorial node.

    This is a precessing circular-path approximation, not a full J2 propagator.
    https://ai-solutions.com/_freeflyeruniversityguide/j2_perturbation.htm
    """
    config = validate_orbit(config)
    inc = math.radians(config["inclination_deg"])
    if not config.get("j2", False) or abs(math.sin(inc)) < 1e-12 or config["inclination_deg"] == 90:
        return 0.0
    radius = EARTH_RADIUS_KM + config["altitude_km"]
    return -1.5*EARTH_J2*math.sqrt(EARTH_MU_KM3_S2/radius**3)*(EARTH_RADIUS_KM/radius)**2*math.cos(inc)


def circular_orbit(config):
    config = validate_orbit(config)
    radius = EARTH_RADIUS_KM + config["altitude_km"]
    inclination, raan, phase = (math.radians(config[k]) for k in
                               ("inclination_deg", "raan_deg", "argument_of_latitude_deg"))
    ci, si, co, so, cu, su = (math.cos(inclination), math.sin(inclination),
                             math.cos(raan), math.sin(raan), math.cos(phase), math.sin(phase))
    speed = math.sqrt(EARTH_MU_KM3_S2 / radius)
    position = [radius * (co*cu-so*su*ci), radius * (so*cu+co*su*ci), radius * su*si]
    velocity = [speed * (-co*su-so*cu*ci), speed * (-so*su+co*cu*ci), speed * cu*si]
    rate = nodal_rate(config)
    warnings = [
        "Circular orbit definition only; time evolution and attitude history are pending.",
        "Spherical Earth reference radius; altitude is radial height above 6378.137 km, not geodetic height.",
        "Two-body circular state; no J2, drag, maneuvers, or Earth-fixed conversion.",
        "The UTC epoch labels the state; changing it alone does not change this inertial orbit shape.",
    ]
    if abs(si) < 1e-12:
        warnings.append("For an equatorial orbit the ascending node is undefined; RAAN is used as a reference convention.")
    if config["altitude_km"] < 160:
        warnings.append("This low altitude is definable mathematically; atmospheric drag and orbital lifetime are not assessed.")
    if config.get("j2", False):
        warnings[0] = "Cartesian central-gravity plus J2 integration from the circular osculating initial state."
        warnings[2] = "J2 includes short-period motion and evolving osculating elements. Earth pole uses IAU 1976 precession / IAU 1980 nutation; no polar motion, drag, higher gravity harmonics or third bodies."
    return {
        "schema_version": 1, "kind": "circular-earth-orbit", "reference_frame": FRAME,
        "orbit": config, "eccentricity": 0.0, "radius_km": radius,
        "circular_speed_km_s": speed,
        "period_s": 2 * math.pi * radius / speed,
        "initial_position_km": position, "initial_velocity_km_s": velocity,
        "constants": {"earth_reference_radius_km": EARTH_RADIUS_KM, "earth_mu_km3_s2": EARTH_MU_KM3_S2},
        "dynamics": {"model": "j2-cartesian" if config.get("j2", False) else "two-body", "j2": EARTH_J2,
                     **({"integrator": "modified-midpoint-extrapolation-order8", "maximum_step_s": min(600, 2*math.pi*radius/speed/80), "dense_output": "quintic-Hermite", "pole_model": "IAU1976-IAU1980-106", "node_rate_is_estimate": True} if config.get("j2", False) else {}),
                     "raan_rate_rad_s": rate, "raan_rate_deg_day": math.degrees(rate)*86400},
        "warnings": warnings,
    }
