from datetime import datetime, timezone
from pathlib import Path
import json
import urllib.parse
import urllib.request

dates = ["1800-01-01T00:00:00Z", "1825-07-01T00:00:00Z", "1850-03-20T12:00:00Z",
         "1875-09-23T00:00:00Z", "1900-01-01T00:00:00Z", "1925-06-21T12:00:00Z",
         "1950-12-21T00:00:00Z", "1975-04-15T06:00:00Z", "2000-01-01T12:00:00Z",
         "2000-02-29T00:00:00Z", "2026-03-20T12:00:00Z", "2026-06-21T12:00:00Z",
         "2026-09-23T00:00:00Z", "2026-11-16T00:00:00Z", "2026-12-21T12:00:00Z",
         "2028-02-29T23:59:59Z", "2035-07-04T00:00:00Z", "2049-01-03T12:00:00Z",
         "2049-12-31T23:59:59Z"]
epoch = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)
jd = [2451545 + (datetime.fromisoformat(t.replace("Z", "+00:00"))-epoch).total_seconds()/86400 for t in dates]
params = {"format": "json", "COMMAND": "'10'", "OBJ_DATA": "'NO'", "MAKE_EPHEM": "'YES'",
          "EPHEM_TYPE": "'VECTORS'", "CENTER": "'500@399'", "REF_PLANE": "'FRAME'",
          "REF_SYSTEM": "'ICRF'", "VEC_CORR": "'NONE'", "OUT_UNITS": "'KM-S'", "VEC_TABLE": "'1'",
          "CSV_FORMAT": "'YES'", "TIME_TYPE": "'UT'", "CAL_TYPE": "'GREGORIAN'",
          "TLIST_TYPE": "'JD'", "TLIST": "'" + ",".join(format(v, '.10f') for v in jd) + "'"}
url = "https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(params)
with urllib.request.urlopen(url, timeout=45) as response:
    payload = json.load(response)
raw = payload.get("result", "")
if "$$SOE" not in raw:
    raise RuntimeError(payload)
rows = raw.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines()
assert len(rows) == len(dates), (len(rows), len(dates))
cases = []
for date, line, expected_jd in zip(dates, rows, jd):
    fields = [x.strip() for x in line.split(",")]
    assert abs(float(fields[0])-expected_jd) < 1e-7
    cases.append({"time_utc": date, "position_km": [float(v) for v in fields[2:5]]})
fixture = {"source": "NASA/JPL Horizons API", "source_url": url,
           "retrieved_utc": datetime.now(timezone.utc).isoformat(), "signature": payload.get("signature"),
           "description": "Geometric Sun (10) relative to Earth center (399), ICRF equatorial, km; input/output UT. No light-time or aberration.",
           "cases": cases}
folder = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
folder.mkdir(exist_ok=True)
(folder / "horizons_sun.json").write_text(json.dumps(fixture, indent=2), encoding="utf-8")
(folder / "horizons_sun_response.txt").write_text(raw, encoding="utf-8")
print(f"Saved {len(cases)} independent Horizons reference vectors.")
