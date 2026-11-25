"""Read the observed modern SLDPRT container locally, without SolidWorks.

This imports saved display geometry, not editable features or exact B-rep.
No source-file writes, network access, external references or CAD application.
"""
from __future__ import annotations

from collections import Counter, defaultdict, deque
import hashlib
import math
from pathlib import Path
import re
from xml.etree import ElementTree as ET
import zlib

from ._vendor.sldprt.blocks import read_blocks
from ._vendor.sldprt.savedmesh import iter_tables, mesh_from_tables
from .core import cross, dot, sub, triangle_geometry, validate

SUPPORTED_CONTAINER_VERSION = b"\x00\x00\x00\x04"
MAX_FILE_BYTES = 64 * 1024 * 1024
MAX_EXPANDED_TOTAL = 256 * 1024 * 1024
MAX_TRIANGLES = 250_000
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def local_name(tag):
    return tag.rsplit("}", 1)[-1]


def xml_root(data):
    # Decode once to detect declarations even in UTF-16. No external references.
    encoding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    text = data.decode(encoding)
    if "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
        raise ValueError("XML document types and entities are unsupported.")
    return ET.fromstring(text)


def property_values(data):
    root = xml_root(data)
    return {node.get("name"): "".join(node.itertext()).strip()
            for node in root.iter() if local_name(node.tag) == "property" and node.get("name")}


def cached_mass_records(data, scope="part-total"):
    """Preserve the observed 14-value saved mass cache, never assign it silently.

    The first twelve positions match the published ISwDMConfiguration mass-property
    order. Raw XML cache units, freshness, override flags and mesh association
    still require review; document display units are not a conversion rule.
    """
    if data is None:
        return [], []
    if scope not in ("part-total", "assembly-total"):
        raise ValueError("Unsupported saved mass scope.")
    try:
        root = xml_root(data)
    except (ET.ParseError, UnicodeError, ValueError) as error:
        return [], [f"Saved mass metadata unavailable: {error}"]
    candidates = defaultdict(list)
    for node in root.iter():
        name = node.get("name", "")
        if local_name(node.tag) == "property" and re.fullmatch(r"SW-MassProp-Config-\d{1,6}", name):
            candidates[name].append(node)
    if len(candidates) > 128:
        return [], ["Saved mass metadata exceeds the supported configuration count; enter reviewed mass manually."]
    records, warnings = [], []
    number = re.compile(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?")
    for name, nodes in candidates.items():
        reason = None
        if len(nodes) != 1:
            reason = "duplicate property"
        else:
            node = nodes[0]
            text = "".join(node.itertext()).strip()
            fields = [v.strip() for v in text.split(",")]
            if len(text) > 4096 or len(fields) != 14 or not all(number.fullmatch(v) for v in fields):
                reason = "unsupported or malformed cache layout"
            else:
                values = [float(v) for v in fields]
                if not all(math.isfinite(v) for v in values) or not 0 < values[5] <= 1e12 or values[3] <= 0 or values[4] <= 0 or any(v < 0 for v in values[6:9]):
                    reason = "invalid physical values"
        if reason:
            warnings.append(f"Saved mass {name} ignored: {reason}.")
            continue
        records.append({"property": name, "configuration_index": int(name.rsplit("-", 1)[1]),
                        "value_as_stored": fields[5], "mass_value": values[5], "units": None,
                        "scope": scope, "source": "docProps/ISolidWorksInformation.xml",
                        "raw_values_as_stored": fields,
                        "requires_review": True,
                        "note": "Saved whole-document configuration mass; confirm units, configuration, freshness, overrides and applicability to the analysis component. Not calculated from tessellation."})
    return records, warnings


def material_records(data):
    root = xml_root(data)
    records, assignments = [], []
    for node in root.iter():
        if local_name(node.tag) == "material":
            raw_name = node.get("name", "")
            database, separator, label = raw_name.partition("|")
            properties = []
            for group in node:
                if local_name(group.tag) == "physicalproperties":
                    for prop in group:
                        raw_value = prop.get("value")
                        properties.append({
                            "code": local_name(prop.tag), "label": prop.get("displayname"),
                            "value_as_stored": raw_value, "units": None,
                            "note": "Units not independently verified; not used for analysis.",
                        })
            records.append({
                "name": label if separator else raw_name, "database": database if separator else None,
                "material_id": node.get("matid"), "properties": properties,
                "source": "swXmlContents/MATERIALTREE",
            })
        elif local_name(node.tag) == "configuration":
            assignments.append({"configuration": node.get("name"), "material_reference": node.get("material")})
    return records, assignments


def topology(mesh):
    """Report undirected closure, directed winding and disconnected shells."""
    edges = defaultdict(list)
    duplicate_keys = Counter()
    for face_index, face in enumerate(mesh.triangles):
        duplicate_keys[tuple(sorted(face))] += 1
        for a, b in zip(face, face[1:] + face[:1]):
            edges[tuple(sorted((a, b)))].append((face_index, a, b))
    neighbors = defaultdict(set)
    inconsistent = 0
    for uses in edges.values():
        if len(uses) == 2:
            first, second = uses
            neighbors[first[0]].add(second[0])
            neighbors[second[0]].add(first[0])
            inconsistent += first[1:] == second[1:]
    unseen = set(range(len(mesh.triangles)))
    shells, signed_volumes = 0, []
    while unseen:
        shells += 1
        queue = deque([unseen.pop()])
        shell = []
        while queue:
            index = queue.popleft()
            shell.append(index)
            for neighbor in neighbors[index]:
                if neighbor in unseen:
                    unseen.remove(neighbor)
                    queue.append(neighbor)
        origin = mesh.vertices[mesh.triangles[shell[0]][0]]
        volume = 0.0
        for index in shell:
            a, b, c = (sub(mesh.vertices[i], origin) for i in mesh.triangles[index])
            volume += dot(a, cross(b, c)) / 6
        signed_volumes.append(volume)
    return {
        "boundary_edges": sum(len(uses) == 1 for uses in edges.values()),
        "nonmanifold_edges": sum(len(uses) > 2 for uses in edges.values()),
        "inconsistent_winding_edges": inconsistent,
        "duplicate_faces": sum(count - 1 for count in duplicate_keys.values()),
        "connected_shells": shells,
        "signed_shell_volumes_m3": signed_volumes,
    }


def read_container(path):
    """Bound and verify every saved stream before interpreting its contents."""
    path = Path(path)
    if path.stat().st_size > MAX_FILE_BYTES:
        raise ValueError("File exceeds this importer's 64 MiB limit.")
    data = path.read_bytes()
    # The first u32 is a per-file identifier, not a constant file signature.
    # Both parts and assemblies use the same observed version-4 envelope.
    # Actual recognition also requires bounded streams, valid CRCs and a
    # supported geometry layout below; a version marker alone is insufficient.
    if len(data) < 8 or data[4:8] != SUPPORTED_CONTAINER_VERSION:
        raise ValueError("Unsupported SolidWorks container; this reader handles the observed modern chunk layout.")
    blocks = read_blocks(data)
    if not blocks or len(blocks) > 4096:
        raise ValueError("No supported block directory, or too many blocks.")
    names = [b.name for b in blocks]
    if len(set(names)) != len(names):
        raise ValueError("Duplicate stream names: configuration/stream selection is ambiguous.")
    if sum(b.expanded for b in blocks) > MAX_EXPANDED_TOTAL:
        raise ValueError("Expanded file exceeds the 256 MiB resource limit.")
    streams, inventory = {}, []
    for block in blocks:
        payload = block.inflate()
        if zlib.crc32(payload) & 0xFFFFFFFF != block.crc:
            raise ValueError(f"{block.name}: CRC mismatch; import refused.")
        streams[block.name] = payload
        inventory.append({"name": block.name, "expanded_bytes": len(payload), "crc_verified": True})
    return data, streams, inventory


def import_solidworks(path):
    suffix = Path(path).suffix.lower()
    if suffix == ".sldasm":
        from .assembly import import_sldasm
        return import_sldasm(path)
    return import_sldprt(path)


def import_sldprt(path):
    path = Path(path)
    if path.suffix.lower() != ".sldprt":
        raise ValueError("Expected a .SLDPRT part or .SLDASM assembly.")
    data, streams, inventory = read_container(path)
    chosen = next((name for name in ("Contents/DisplayLists", "FaceTessellations")
                   if name in streams and list(iter_tables(streams[name]))), None)
    if chosen is None:
        raise ValueError("No supported saved display mesh. Exact B-rep tessellation is not implemented.")
    payload = streams[chosen]
    tables = list(iter_tables(payload))
    count = sum(t.triangles for t in tables)
    if count <= 0 or count > MAX_TRIANGLES:
        raise ValueError("Saved triangle count is empty or exceeds the 250,000 triangle limit.")
    # Keep meters. The upstream writer default is millimeters; never use it here.
    mesh = mesh_from_tables(payload, tables, scale=1.0)
    if not all(all(math.isfinite(x) for x in vertex) for vertex in mesh.vertices):
        raise ValueError("Saved geometry contains non-finite coordinates.")
    # Repeated vertices are permitted in display strips as zero-area stitching.
    # Remove only exact repeats after strip winding has already been decoded.
    # Distinct vertices that collapse at weld tolerance remain an import error.
    faces = [face for face in mesh.triangles if len({mesh.vertices[i] for i in face}) == 3]
    omitted_repeats = len(mesh.triangles) - len(faces)
    if not faces:
        raise ValueError("Saved display mesh contains no nondegenerate triangles.")
    if omitted_repeats:
        used = sorted({i for face in faces for i in face})
        remap = {old: new for new, old in enumerate(used)}
        mesh.vertices = [mesh.vertices[i] for i in used]
        mesh.triangles = [tuple(remap[i] for i in face) for face in faces]
    mesh.weld(tolerance=1e-9)
    if len(mesh.triangles) != count - omitted_repeats:
        raise ValueError("Welding removed collapsed triangles; geometry needs review before import.")
    warnings = [
        "Saved display tessellation only; CAD image quality controls curved-surface accuracy.",
        "Configuration/body-to-mesh associations and body material overrides are not decoded.",
        "Part material assignments are reported as metadata; no material is automatically applied to merged geometry.",
        "Coatings, solar absorptance and infrared emittance remain unassigned.",
        "This import check does not run exposure, orbit, temperature or electrical-power calculations.",
    ]
    if omitted_repeats:
        warnings.append(f"Omitted {omitted_repeats} zero-area saved display triangles with exactly repeated vertices; nonzero-area geometry was retained.")
    triangles = []
    degenerate = 0
    for face in mesh.triangles:
        tri = [list(mesh.vertices[i]) for i in face]
        try:
            triangle_geometry(tri)
        except ValueError:
            degenerate += 1
            continue
        triangles.append(tri)
    if degenerate:
        raise ValueError(f"{degenerate} degenerate saved triangles; review the mesh before analysis.")
    quality = topology(mesh)
    if any(quality[k] for k in ("boundary_edges", "nonmanifold_edges", "inconsistent_winding_edges", "duplicate_faces")):
        warnings.append("Mesh topology has defects; review the quality counts before analysis.")
    materials, assignments = [], []
    if "swXmlContents/MATERIALTREE" in streams:
        try:
            materials, assignments = material_records(streams["swXmlContents/MATERIALTREE"])
        except (ET.ParseError, UnicodeError, ValueError) as error:
            warnings.append(f"Material metadata unavailable: {error}")
    metadata = {}
    if "docProps/ISolidWorksInformation.xml" in streams:
        try:
            props = property_values(streams["docProps/ISolidWorksInformation.xml"])
            # Preserve useful CAD context without copying author names or old source paths.
            metadata = {k: props[k] for k in ("SW-Configuration Name", "SW_UnitSystem", "SW_UnitsLinear") if k in props}
        except (ET.ParseError, UnicodeError, ValueError) as error:
            warnings.append(f"Configuration metadata unavailable: {error}")
    component = {
        "id": "saved-part-mesh", "name": path.stem,
        "material": {"name": None, "database": None, "source": "Awaiting mesh/body material mapping"},
        "surface": {"name": "Unassigned", "solar_absorptance": None, "infrared_emittance": None, "source": None},
        "triangles": triangles,
    }
    mass_properties, mass_warnings = cached_mass_records(streams.get("docProps/ISolidWorksInformation.xml"))
    warnings.extend(mass_warnings)
    model = {
        "schema_version": 1, "units": "m",
        "source": {"type": "solidworks-native-saved-mesh", "name": path.name,
                   "sha256": hashlib.sha256(data).hexdigest(), "mesh_stream": chosen,
                   "coordinate_units": "meters, according to the saved-mesh decoder",
                   "metadata": metadata, "materials": materials, "material_assignments": assignments,
                   "mass_properties": mass_properties},
        "import_warnings": warnings,
        "components": [component],
    }
    validate(model)
    quality.update({
        "vertices": len(mesh.vertices), "triangles": len(triangles),
        "dimensions_mm": [x * 1000 for x in mesh.dimensions()],
        "surface_area_m2": sum(triangle_geometry(t)[0] for t in triangles),
        "mesh_tables": len(tables), "all_block_crcs_verified": True,
        "saved_triangle_count": count, "omitted_repeated_vertex_triangles": omitted_repeats,
        "coordinate_weld_tolerance_m": 1e-9,
    })
    inspection = {
        "source_file": path.name, "source_sha256": model["source"]["sha256"],
        "status": "saved display geometry and metadata decoded",
        "mesh": quality, "materials": materials, "material_assignments": assignments, "mass_properties": mass_properties,
        "streams": inventory, "warnings": warnings,
        "independent_CAD_comparison": "pending",
    }
    preview = streams.get("PreviewPNG")
    return model, inspection, preview if preview and preview.startswith(PNG_MAGIC) else None
