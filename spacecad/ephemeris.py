"""Offline geometric Sun approximation in J2000 equatorial axes.

JPL Table 1 Earth/Moon-barycenter elements, 1800 <= year < 2050:
https://ssd.jpl.nasa.gov/planets/approx_pos.html
The EMB is used as an Earth-center proxy. UTC is used as a TDB proxy;
no light-time, aberration, nutation, leap-second or lunar correction.
"""
from datetime import datetime, timezone
import math
import re

AU_KM = 149597870.7
MODEL = "jpl-approx-emb-j2000-v1"
MIN_UTC = "1800-01-01T00:00:00.000Z"
MAX_UTC_EXCLUSIVE = "2050-01-01T00:00:00.000Z"
EPOCH = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)


def sun_at_utc(time_utc):
    if not isinstance(time_utc, str) or not re.fullmatch(
            r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z", time_utc):
        raise ValueError("Sun time must be a UTC timestamp with seconds and optional milliseconds.")
    try:
        date = datetime.fromisoformat(time_utc.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("Sun time is not a valid UTC calendar date.") from None
    if not 1800 <= date.year < 2050:
        raise ValueError("Date-based Sun supports 1800-01-01 through 2049-12-31 UTC; choose Manual for other dates.")
    t = (date - EPOCH).total_seconds() / (86400 * 36525)
    a = 1.00000261 + 0.00000562 * t
    e = 0.01671123 - 0.00004392 * t
    inc = math.radians(-0.00001531 - 0.01294668 * t)
    peri = math.radians((102.93768193 + 0.32327364 * t) % 360)
    mean = math.radians(((100.46457166 + 35999.37244981 * t
                         - (102.93768193 + 0.32327364 * t) + 180) % 360) - 180)
    eccentric = mean
    for _ in range(12):
        correction = (eccentric - e * math.sin(eccentric) - mean) / (1 - e * math.cos(eccentric))
        eccentric -= correction
        if abs(correction) < 1e-14:
            break
    x = a * (math.cos(eccentric) - e)
    y = a * math.sqrt(1 - e * e) * math.sin(eccentric)
    # Ascending node is zero in JPL Table 1. Negate Earth heliocentric
    # position to obtain the approximate Earth-to-Sun vector.
    xe = -(math.cos(peri) * x - math.sin(peri) * y)
    ye = -(math.sin(peri) * math.cos(inc) * x + math.cos(peri) * math.cos(inc) * y)
    ze = -(math.sin(peri) * math.sin(inc) * x + math.cos(peri) * math.sin(inc) * y)
    obliquity = math.radians(23.43928)
    vector = [xe * AU_KM, (math.cos(obliquity) * ye - math.sin(obliquity) * ze) * AU_KM,
              (math.sin(obliquity) * ye + math.cos(obliquity) * ze) * AU_KM]
    radius = math.hypot(*vector)
    return {"model": MODEL, "time_utc": date.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "reference_frame": "J2000-equatorial", "position_km": vector,
            "right_ascension_deg": math.degrees(math.atan2(vector[1], vector[0])) % 360,
            "declination_deg": math.degrees(math.asin(vector[2] / radius)), "distance_au": radius / AU_KM}
