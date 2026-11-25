"""Circular propagation from an immutable epoch, with optional secular J2 node drift.

No numerical stepping, short-period J2 terms, ephemeris or attitude dynamics.
UTC labels use civil calendar arithmetic and omit leap-second modeling.
"""
from datetime import datetime, timedelta
import math

from .core import number
from .orbit import circular_orbit, validate_orbit, nodal_rate

MAX_ELAPSED_S = 366 * 86400


def validate_end_date(orbit_config, end_utc):
    orbit = validate_orbit(orbit_config)
    end = validate_orbit({**orbit, "epoch_utc": end_utc})["epoch_utc"]
    duration = (datetime.fromisoformat(end.replace("Z", "+00:00")) -
                datetime.fromisoformat(orbit["epoch_utc"].replace("Z", "+00:00"))).total_seconds()
    if not 0 < duration <= MAX_ELAPSED_S:
        raise ValueError("End date must follow the start date by at most 366 days.")
    return {"end_date_utc": end, "duration_s": duration}


def validate_elapsed(value):
    if not number(value) or not 0 <= value <= MAX_ELAPSED_S:
        raise ValueError("Elapsed simulation time must be finite and between 0 and 366 days.")
    return float(value)


def state_at_time(config, elapsed_s):
    config = validate_orbit(config)
    elapsed = validate_elapsed(elapsed_s)
    reference = circular_orbit(config)
    # Reducing time before computing the angle avoids very large trig arguments.
    angle = (config["argument_of_latitude_deg"] +
             360 * (elapsed % reference["period_s"]) / reference["period_s"]) % 360
    drift = math.degrees(nodal_rate(config))*elapsed
    raan = (config["raan_deg"]+drift) % 360
    sample = circular_orbit({**config, "argument_of_latitude_deg": angle, "raan_deg": raan})
    epoch = datetime.fromisoformat(config["epoch_utc"].replace("Z", "+00:00"))
    try:
        date = epoch + timedelta(milliseconds=math.floor(elapsed * 1000))
    except OverflowError:
        raise ValueError("Simulation time would fall outside calendar years 1..9999.") from None
    return {
        "elapsed_s": elapsed, "time_utc": date.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "argument_of_latitude_deg": angle, "position_km": sample["initial_position_km"],
        "velocity_km_s": sample["initial_velocity_km_s"], "period_s": reference["period_s"],
        "raan_deg": raan, "raan_drift_deg": drift, "dynamics": reference["dynamics"],
    }


def validate_playback(config, orbit_config):
    if not isinstance(config, dict) or set(config) != {"elapsed_s", "duration_s", "rate"}:
        raise ValueError("Playback needs elapsed_s, duration_s and rate.")
    elapsed = validate_elapsed(config["elapsed_s"])
    duration = validate_elapsed(config["duration_s"])
    rate = config["rate"]
    if duration <= 0 or elapsed > duration:
        raise ValueError("Playback duration must be positive and contain the elapsed time.")
    if not number(rate) or not 0.1 <= rate <= 10000:
        raise ValueError("Playback rate must be between 0.1 and 10000.")
    state_at_time(orbit_config, duration)
    return {"elapsed_s": elapsed, "duration_s": duration, "rate": float(rate)}
