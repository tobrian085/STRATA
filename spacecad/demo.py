"""Synthetic geometry with analytic areas; no hardware material claims."""


def plate(cid, name, x0, y0, x1, y1, z, alpha=None):
    a, b, c, d = ([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z])
    return {
        "id": cid, "name": name,
        "material": {"name": None, "database": None, "source": "synthetic geometry"},
        "surface": {
            "name": "Illustrative surface" if alpha is not None else "Unassigned",
            "solar_absorptance": alpha, "infrared_emittance": None,
            "source": "Demo assumption only; not measured material data" if alpha is not None else None,
        },
        "triangles": [[a, b, c], [a, c, d]],
    }


def make_demo():
    return {
        "schema_version": 1, "units": "m",
        "source": {"type": "synthetic", "name": "Plate and offset blocker"},
        "components": [
            plate("plate", "1 m² exposed plate", 0, 0, 1, 1, 0, 0.4),
            plate("blocker", "0.25 m² blocker", 0, 0, 0.5, 0.5, 0.2),
        ],
    }
