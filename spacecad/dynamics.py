"""Absolute-epoch two-body circular or Cartesian J2 propagation.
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
    drift = 0.0
    raan = (config["raan_deg"]+drift) % 360
    sample = circular_orbit({**config, "argument_of_latitude_deg": angle, "raan_deg": raan})
    inclination = config['inclination_deg']
    if config.get('j2', False):
        from .j2 import propagator
        initial = tuple(reference['initial_position_km']+reference['initial_velocity_km_s'])
        y = propagator(initial, config['epoch_utc'], reference['period_s']).at(elapsed)
        sample['initial_position_km'], sample['initial_velocity_km_s'] = y[:3], y[3:]
        x, yy, z, vx, vy, vz = y
        hx, hy, hz = yy*vz-z*vy, z*vx-x*vz, x*vy-yy*vx
        hn = math.sqrt(hx*hx+hy*hy+hz*hz)
        inclination = math.degrees(math.acos(max(-1, min(1, hz/hn))))
        raan = math.degrees(math.atan2(hx, -hy)) % 360 if math.hypot(hx, hy)/hn > 1e-12 else config['raan_deg']
        inc, node = math.radians(inclination), math.radians(raan)
        angle = math.degrees(math.atan2(z/math.sin(inc), x*math.cos(node)+yy*math.sin(node))) % 360 if abs(math.sin(inc)) > 1e-10 else (math.degrees(math.atan2(yy, x))-raan) % 360
        estimated = math.degrees(nodal_rate(config))*elapsed
        drift = estimated+(raan-config['raan_deg']-estimated+180) % 360-180
        if elapsed == 0:
            raan, angle, drift, inclination = config['raan_deg'], config['argument_of_latitude_deg'], 0.0, config['inclination_deg']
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
        "inclination_deg": inclination, "radius_km": math.hypot(*sample['initial_position_km']),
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
    orbit = validate_orbit(orbit_config)
    try:
        datetime.fromisoformat(orbit['epoch_utc'].replace('Z', '+00:00')) + timedelta(milliseconds=math.floor(duration*1000))
    except OverflowError:
        raise ValueError('Simulation time would fall outside calendar years 1..9999.') from None
    return {"elapsed_s": elapsed, "duration_s": duration, "rate": float(rate)}
