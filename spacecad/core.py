"""Single-direction, opaque-surface solar exposure. SI units throughout."""
from __future__ import annotations

import math


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


def scale(a, s):
    return tuple(x * s for x in a)


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2],
            a[0]*b[1]-a[1]*b[0])


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def unit(v):
    if len(v) != 3 or not all(number(x) for x in v):
        raise ValueError("A direction must contain three finite numbers.")
    length = math.sqrt(dot(v, v))
    if not length or not math.isfinite(length):
        raise ValueError("Direction length must be finite and nonzero.")
    return scale(v, 1 / length)


def triangle_geometry(triangle):
    vector = cross(sub(triangle[1], triangle[0]), sub(triangle[2], triangle[0]))
    length = math.sqrt(dot(vector, vector))
    if length <= 0 or not math.isfinite(length):
        raise ValueError("Degenerate or numerically invalid triangle.")
    return length / 2, scale(vector, 1 / length)


def validate(model):
    if not isinstance(model, dict) or model.get("schema_version") != 1 or model.get("units") != "m":
        raise ValueError("Expected schema_version 1 with explicit units 'm'.")
    components = model.get("components")
    if not isinstance(components, list) or not components:
        raise ValueError("At least one component is required.")
    import_warnings = model.get("import_warnings", [])
    if not isinstance(import_warnings, list) or not all(isinstance(w, str) for w in import_warnings):
        raise ValueError("import_warnings must be a list of strings.")
    ids = set()
    for component in components:
        cid = component.get("id")
        if not isinstance(cid, str) or not cid or cid in ids:
            raise ValueError("Each component needs a unique nonempty string id.")
        ids.add(cid)
        if not isinstance(component.get("name"), str):
            raise ValueError("Each component needs a name.")
        appearance = component.get("appearance")
        if appearance is not None:
            rgb = appearance.get("color_rgb") if isinstance(appearance, dict) else None
            if (not isinstance(rgb, list) or len(rgb) != 3 or
                    not all(number(x) and 0 <= x <= 1 for x in rgb) or not appearance.get("source")):
                raise ValueError("Appearance needs three RGB values in [0, 1] and a source; it is display-only.")
        material = component.get("material")
        surface = component.get("surface")
        if not isinstance(material, dict) or not isinstance(surface, dict):
            raise ValueError("Each component needs material and surface records.")
        for field in ("solar_absorptance", "infrared_emittance"):
            value = surface.get(field)
            if value is not None and (not number(value) or not 0 <= value <= 1):
                raise ValueError(f"{field} must be null or a finite number in [0, 1].")
            if value is not None and not surface.get("source"):
                raise ValueError("Assigned surface coefficients need a source or assumption.")
        triangles = component.get("triangles")
        if not isinstance(triangles, list) or not triangles:
            raise ValueError(f"{cid}: no triangles.")
        for tri in triangles:
            if (not isinstance(tri, list) or len(tri) != 3 or
                    any(not isinstance(v, list) or len(v) != 3 or
                        not all(number(x) for x in v) for v in tri)):
                raise ValueError("Triangles must be lists of three finite XYZ vertices.")
            triangle_geometry(tri)
    return model


def hit(origin, direction, triangle, epsilon):
    """Two-sided Moller-Trumbore intersection, ignoring hits at the origin."""
    a, b, c = triangle
    e1, e2 = sub(b, a), sub(c, a)
    p = cross(direction, e2)
    determinant = dot(e1, p)
    tolerance = 1e-12 * math.sqrt(dot(e1, e1) * dot(e2, e2))
    if abs(determinant) <= tolerance:
        return False
    inverse = 1 / determinant
    offset = sub(origin, a)
    u = dot(offset, p) * inverse
    if u < -1e-12 or u > 1 + 1e-12:
        return False
    q = cross(offset, e1)
    v = dot(direction, q) * inverse
    return (v >= -1e-12 and u + v <= 1 + 1e-12
            and dot(e2, q) * inverse > epsilon)


def sample_points(triangle, resolution):
    """Centroids of n² equal-area subtriangles, deterministic and uniform."""
    a, b, c = triangle
    ab, ac = sub(b, a), sub(c, a)
    for i in range(resolution):
        for j in range(resolution - i):
            yield add(a, add(scale(ab, (i+1/3)/resolution), scale(ac, (j+1/3)/resolution)))
            if i + j < resolution - 1:
                yield add(a, add(scale(ab, (i+2/3)/resolution), scale(ac, (j+2/3)/resolution)))


def analyze(model, sun=(0, 0, 1), irradiance=1361.0, samples=6):
    validate(model)
    direction = unit(sun)
    if not number(irradiance) or irradiance < 0:
        raise ValueError("Irradiance must be finite and nonnegative.")
    if not isinstance(samples, int) or isinstance(samples, bool) or not 1 <= samples <= 64:
        raise ValueError("Samples must be an integer from 1 to 64.")
    triangles = [tri for comp in model["components"] for tri in comp["triangles"]]
    vertices = [v for tri in triangles for v in tri]
    extent = max(max(v[k] for v in vertices)-min(v[k] for v in vertices) for k in range(3))
    epsilon = extent * 1e-10
    results, index = [], 0
    warnings = [
        "Single Sun direction; no orbit, eclipse, temperature or electrical-power calculation.",
        "Opaque surfaces; sampled visibility; outward triangle winding is assumed.",
        "CAD tessellation and visibility sampling require convergence checks on real models.",
    ]
    warnings.extend(model.get("import_warnings", []))
    for component in model["components"]:
        area = facing = projected = 0.0
        visibility = []
        for tri in component["triangles"]:
            tri_area, normal = triangle_geometry(tri)
            cosine = max(0.0, dot(normal, direction))
            fraction = 0.0
            if cosine > 1e-14:
                lit = 0
                for point in sample_points(tri, samples):
                    origin = add(point, scale(direction, epsilon))
                    blocked = any(hit(origin, direction, other, epsilon)
                                  for other_index, other in enumerate(triangles) if other_index != index)
                    lit += not blocked
                fraction = lit / samples**2
            area += tri_area
            facing += tri_area * cosine
            projected += tri_area * cosine * fraction
            visibility.append(fraction)
            index += 1
        alpha = component["surface"].get("solar_absorptance")
        incident = irradiance * projected
        if not component["material"].get("name"):
            warnings.append(f'{component["name"]}: engineering material is unassigned.')
        if alpha is None:
            warnings.append(f'{component["name"]}: absorbed power unavailable; solar absorptance is missing.')
        results.append({
            "id": component["id"], "name": component["name"],
            "material": component["material"], "surface": component["surface"],
            "surface_area_m2": area, "unoccluded_projected_area_m2": facing,
            "lit_projected_area_m2": projected, "incident_solar_w": incident,
            "absorbed_solar_w": None if alpha is None else alpha * incident,
            "triangle_lit_fraction": visibility,
        })
    return {
        "status": "development single-direction analysis",
        "sun_direction_body": direction, "irradiance_w_m2": irradiance,
        "samples_per_triangle": samples**2, "components": results,
        "total_incident_solar_w": sum(r["incident_solar_w"] for r in results),
        "warnings": warnings,
    }
