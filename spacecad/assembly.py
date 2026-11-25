"""Read a bounded native assembly display-cache profile, without SolidWorks.

Assembly graph, row-vector transforms, COLORREF and visual-property framing:
cadmpeg, docs/formats/sldprt.md, CC BY 4.0 (see THIRD_PARTY_NOTICES.md).
Directory/group framing was independently inspected in the user's Piston.SLDASM.
This is saved display geometry, not B-rep or a mate solver. Unsupported profiles
are rejected; external paths in CAD metadata are never opened.
"""
from __future__ import annotations

import hashlib
import math
from pathlib import Path
import struct
from xml.etree import ElementTree as ET

from ._vendor.sldprt.savedmesh import iter_tables, mesh_from_tables
from ._vendor.sldprt.mesh import Mesh
from .core import dot, triangle_geometry, validate
from .native import MAX_TRIANGLES, PNG_MAGIC, cached_mass_records, local_name, read_container, topology, xml_root

MAX_COMPONENTS = 512


class Cursor:
    def __init__(self, data, pos=0):
        self.data, self.pos = data, pos

    def take(self, n):
        if n < 0 or self.pos + n > len(self.data):
            raise ValueError("Truncated assembly cache record.")
        value = self.data[self.pos:self.pos+n]
        self.pos += n
        return value

    def u32(self):
        return struct.unpack("<I", self.take(4))[0]

    def text(self):
        if self.take(3) != b"\xff\xfe\xff":
            raise ValueError("Unsupported assembly string framing.")
        size = self.take(1)[0]
        if size == 255:
            size = struct.unpack("<H", self.take(2))[0]
        if size > 4096:
            raise ValueError("Assembly string is too long.")
        try:
            return self.take(2*size).decode("utf-16le")
        except UnicodeError as error:
            raise ValueError("Invalid assembly string.") from error


def colorref(value):
    if not isinstance(value, int) or isinstance(value, bool) or not 0 <= value <= 0xffffff:
        raise ValueError("Unsupported packed CAD color.")
    return [(value >> shift & 255) / 255 for shift in (0, 8, 16)]


def directory(data):
    c = Cursor(data)
    if (c.u32(), c.u32()) != (2, 2):
        raise ValueError("Unsupported assembly tessellation directory version.")
    count = c.u32()
    if not 1 <= count <= MAX_COMPONENTS:
        raise ValueError("Unsupported assembly component count.")
    records = {}
    for ordinal in range(1, count+1):
        if c.u32() != ordinal:
            raise ValueError("Invalid assembly directory ordering.")
        name, stamp = c.text(), c.u32()
        if c.take(16) != bytes(16):
            raise ValueError("Unsupported assembly directory flags.")
        key, stream, index = c.take(8), c.text(), c.u32()
        if c.u32() != 1:
            raise ValueError("Unsupported assembly cache state.")
        token = c.u32()
        if (c.u32(), c.u32()) != (80, 6):
            raise ValueError("Unsupported assembly display-cache profile.")
        if not name or name in records or not any(key) or not token or any(x in stream for x in '/\\.'):
            raise ValueError("Ambiguous assembly cache identity.")
        records[name] = dict(stamp=stamp, key=key, stream="FaceTessellations/"+stream, index=index)
    if c.pos != len(data):
        raise ValueError("Unsupported assembly directory trailer.")
    return records


def matrix(text):
    values = [float(x) for x in text.split()]
    if len(values) != 16 or not all(math.isfinite(x) for x in values):
        raise ValueError("Assembly placement needs 16 finite values.")
    if any(abs(values[k]) > 1e-9 for k in (3, 7, 11)) or abs(values[15]-1) > 1e-9:
        raise ValueError("Unsupported projective/scaled assembly placement.")
    rows = [values[i:i+3] for i in (0, 4, 8)]
    for i in range(3):
        for j in range(3):
            if abs(dot(rows[i], rows[j]) - (i == j)) > 1e-7:
                raise ValueError("Assembly placement is not rigid.")
    determinant = (rows[0][0]*(rows[1][1]*rows[2][2]-rows[1][2]*rows[2][1])
                   - rows[0][1]*(rows[1][0]*rows[2][2]-rows[1][2]*rows[2][0])
                   + rows[0][2]*(rows[1][0]*rows[2][1]-rows[1][1]*rows[2][0]))
    return values, determinant < 0


def placed(point, transform):
    return [sum(point[i]*transform[i*4+j] for i in range(3)) + transform[12+j] for j in range(3)]


def children(node, kind):
    return [n for n in node if local_name(n.tag) == kind]


def assembly_tree(data):
    try:
        root = xml_root(data)
    except (ET.ParseError, UnicodeError) as error:
        raise ValueError("Invalid assembly component XML.") from error
    ids = [n.get("id") for n in root.iter() if n.get("id") is not None]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate assembly XML identities.")
    configs = [n for n in root.iter() if local_name(n.tag) == "swConfiguration" and n.get("swMostRecentConfiguration") == "YES"]
    if len(configs) != 1:
        raise ValueError("Assembly needs one unambiguous active configuration.")
    config = configs[0]
    if config.get("swConfigurationNeedsUpdate") != "NO" or config.get("swDefeatureConfiguration") != "NO":
        raise ValueError("Assembly configuration cache is stale or simplified.")
    models = {n.get("id"): n for n in root.iter() if local_name(n.tag) == "swModel"}
    files = {n.get("id"): n for n in root.iter() if local_name(n.tag) == "swFile"}
    model = models.get(config.get("swModelRef"))
    if model is None or files.get(model.get("swFileRef")) is None or files[model.get("swFileRef")].get("swDocType") != "ASSEMBLY":
        raise ValueError("Missing active assembly model.")
    if model.get("swAssemblyFeatureEffectedComponents", "").strip():
        raise ValueError("Assembly-level feature modifications need explicit mesh association.")
    refs = children(model, "swReference")
    if not 1 <= len(refs) <= MAX_COMPONENTS:
        raise ValueError("Unsupported active assembly component count.")
    states = [n for n in config.iter() if local_name(n.tag) == "swDisplayState"]
    if len(states) != 1 or any(x != "Yes" for x in states[0].get("swShowState", "").split(',') if x):
        raise ValueError("Multiple or hidden display states need explicit selection.")
    lists = [n for n in config.iter() if local_name(n.tag) == "swDisplayStateList"]
    if len(lists) != 1 or lists[0].get("swCompNameList", "").strip(',').split(',') != [r.get("swID") for r in refs]:
        raise ValueError("Assembly display state does not match its components.")
    if len(states[0].get("swShowState", "").strip(',').split(',')) != len(refs):
        raise ValueError("Incomplete assembly display state.")
    colors = {}
    for group in children(model, "swPropertyList"):
        for prop in children(group, "swProperty"):
            if prop.get("swColor") is None:
                continue
            name = prop.get("swReference")
            if name in colors:
                raise ValueError("Conflicting assembly appearance overrides.")
            fields = prop.get("swColor").split()
            if len(fields) != 9 or not all(math.isfinite(float(x)) for x in fields):
                raise ValueError("Unsupported assembly appearance record.")
            colors[name] = colorref(int(fields[0]))
    instances = {}
    for ref in refs:
        if any(ref.get(k) != "NO" for k in ("swSuppressed", "swHidden", "swFlexible", "swIsVirtualComponent")):
            raise ValueError("Hidden, suppressed, flexible or virtual components are not supported yet.")
        part = models.get(ref.get("swModelRef"))
        file = files.get(part.get("swFileRef")) if part is not None else None
        if file is None or file.get("swDocType") != "PART" or children(part, "swReference"):
            raise ValueError("Missing part reference or unsupported nested assembly.")
        if ref.get("swConfigurationName") != part.get("swConfigurationName") or ref.get("swConfigurationId") != part.get("swConfigurationId"):
            raise ValueError("Component configuration does not match its saved mesh.")
        name = ref.get("swName", "")+"-"+ref.get("swReferenceNumber", "")+"@"+model.get("swName", "")
        if name in instances:
            raise ValueError("Duplicate assembly instance name.")
        transform, mirrored = matrix(ref.get("swTransform", ""))
        instances[name] = dict(name=ref.get("swComponentName") or ref.get("swName"),
                               stamp=int(part.get("swLastModifiedStamp", "-1")),
                               transform=transform, mirrored=mirrored, color=colors.get(name),
                               configuration=part.get("swConfigurationName"))
    if set(colors) - set(instances):
        raise ValueError("Appearance override references an unknown instance.")
    return config.get("swName"), instances


def visual_payload(data, pos):
    """Validate a complete tokenless moVisualProperties payload, not an RGB scan."""
    c = Cursor(data, pos)
    rgb = colorref(c.u32())
    c.u32()
    colorref(c.u32())
    c.text(); c.text()
    scalars = struct.unpack("<6d", c.take(48))
    if not all(math.isfinite(x) for x in scalars):
        raise ValueError("Invalid appearance scalars.")
    flag = c.u32()
    if flag == 1:
        c.take(104); c.text(); c.take(22)
        # Texture colors are not reproduced by this solid-color profile.
        raise ValueError("Textured assembly appearance is not supported yet.")
    if flag != 0:
        raise ValueError("Unsupported appearance texture flag.")
    state = c.pos
    for count in (5, 6):
        try:
            c.pos = state
            c.take(4*count)
            if c.text() != "":
                continue
            c.take(16); c.text(); c.take(81); c.text(); c.take(12); c.text()
            return rgb, c.pos
        except ValueError:
            pass
    raise ValueError("Incomplete appearance payload.")


def class_body(data, token):
    marker = b"\xff\xff\x01\x00" + struct.pack("<H", len(token)) + token
    at = data.find(marker)
    if at < 0 or data.find(marker, at+1) >= 0:
        raise ValueError("Unsupported or ambiguous saved appearance class.")
    return at + len(marker)


def single_body_color(display, instance, all_names, face_count):
    """Conservative first-declared, single-body cache appearance profile.

    Do not generalize body-default color to multiple bodies or ignore local
    overrides. Only a uniquely framed body property with exactly one complete
    visual payload and no face-local payloads supplies a color here.
    """
    def frame(text):
        raw = text.encode("utf-16le")
        n = len(raw)//2
        return b"\xff\xfe\xff"+(bytes([n]) if n < 255 else b"\xff"+struct.pack("<H", n))+raw
    starts = []
    for name in all_names:
        needle = frame(name)
        at = display.find(needle)
        if at < 0 or display.find(needle, at+1) >= 0:
            raise ValueError("Cannot uniquely bind saved component appearance.")
        starts.append((at, name))
    starts.sort()
    at = next(at for at, name in starts if name == instance)
    end = next((p for p, _ in starts if p > at), len(display))
    segment = display[at:end]
    part = class_body(segment, b"uoTempPartTessData_c")
    body = class_body(segment, b"uoTempBodyTessData_c")
    prop = class_body(segment, b"uoBodyPropInfo_c")
    face = class_body(segment, b"uoTempFaceTessData_c")
    if not part < body < face < prop or segment[part:part+2] != b"\x01\x00" or segment[body:body+2] != struct.pack("<H", face_count):
        raise ValueError("Cannot prove a single-body appearance scope.")
    # Discover the stream-specific class reference only through complete payloads.
    declaration = class_body(display, b"moVisualProperties_c")
    candidates = []
    for p in range(declaration, len(display)-22):
        if display[p+1] == 0x80 and 1 <= display[p] <= 254 and display[p+14:p+17] == b"\xff\xfe\xff":
            try:
                rgb, finish = visual_payload(display, p+2)
                candidates.append((display[p:p+2], p, finish, rgb))
            except ValueError:
                pass
    tags = {x[0] for x in candidates}
    if len(tags) != 1:
        raise ValueError("Ambiguous saved appearance class reference.")
    scoped = [(p-at, rgb) for _, p, finish, rgb in candidates if at <= p and finish <= end]
    if len(scoped) != 1 or scoped[0][0] <= prop:
        raise ValueError("Face overrides or multiple body appearances need explicit mapping.")
    # Body property header: zero u16, one body record, flags, framed body name,
    # zero/one cells, null object, then the validated appearance reference.
    c = Cursor(segment, prop)
    if c.take(2) != bytes(2) or c.u32() != 1 or c.u32() != 6 or c.u32() != 0 or c.u32() != 1 or c.u32() != 0:
        raise ValueError("Unsupported saved body property header.")
    c.text()
    if (c.u32(), c.u32(), c.u32()) != (0, 1, 0xffffffff) or c.pos != scoped[0][0]:
        raise ValueError("Unsupported body appearance binding.")
    return scoped[0][1]


def decode_assembly(streams):
    required = ("swXmlContents/COMPINSTANCETREE", "FaceTessellations/Directory", "Contents/DisplayLists")
    if any(name not in streams for name in required):
        raise ValueError("Assembly needs its embedded component tree and full display cache.")
    configuration, instances = assembly_tree(streams[required[0]])
    records = directory(streams[required[1]])
    if set(records) != set(instances):
        raise ValueError("Saved cache does not cover every active assembly instance.")
    groups = {}
    for name, record in records.items():
        if record["stamp"] != instances[name]["stamp"]:
            raise ValueError("Stale component tessellation stamp.")
        data = streams.get(record["stream"])
        if data is None:
            raise ValueError("Missing embedded component geometry stream.")
        at = data.find(record["key"])
        if at < 4 or data.find(record["key"], at+1) >= 0:
            raise ValueError("Ambiguous component mesh key.")
        start = at-4
        header = Cursor(data, start)
        index = header.u32()
        header.take(8)
        faces = header.u32()
        if index != record["index"] or faces <= 0 or faces > MAX_TRIANGLES:
            raise ValueError("Invalid component mesh group header.")
        identity = record["stream"], start
        if identity in groups:
            raise ValueError("Duplicate component cache group.")
        groups[identity] = (name, faces)
    components, stats, total = [], [], 0
    used_tables = set()
    for (stream, start), (name, face_count) in groups.items():
        data = streams[stream]
        end = min((p for s, p in groups if s == stream and p > start), default=len(data))
        tables = list(iter_tables(data[start:end]))
        if len(tables) != face_count or tables[0].start != 56:
            raise ValueError("Incomplete component face-cache coverage.")
        h = struct.unpack_from("<10I", data, start+16)
        if h[:5] != (tables[0].triangles, len(tables[0].lengths), 1, 0, 0) or not h[5] or any(h[6:]):
            raise ValueError("Unsupported component face-cache header.")
        total += sum(t.triangles for t in tables)
        if total > MAX_TRIANGLES:
            raise ValueError("Assembly exceeds the 250,000 triangle limit.")
        used_tables.update((stream, start+t.start) for t in tables)
        mesh = mesh_from_tables(data[start:end], tables, scale=1)
        if not all(all(math.isfinite(x) for x in v) for v in mesh.vertices):
            raise ValueError("Non-finite assembly mesh coordinate.")
        before = len(mesh.triangles)
        mesh.weld(tolerance=1e-9)
        if len(mesh.triangles) != before:
            raise ValueError("Collapsed component triangles.")
        instance = instances[name]
        triangles = [[placed(mesh.vertices[k], instance["transform"]) for k in tri] for tri in mesh.triangles]
        if instance["mirrored"]:
            triangles = [[a, c, b] for a, b, c in triangles]
        color = instance["color"]
        source = "swXmlContents/COMPINSTANCETREE: component appearance override"
        if color is None:
            try:
                color = single_body_color(streams["Contents/DisplayLists"], name, instances, face_count)
                source = "Contents/DisplayLists: validated single-body saved appearance"
            except ValueError:
                source = None
        component = {"id": "assembly-"+str(len(components)+1), "name": instance["name"],
                     "instance": name, "configuration": instance["configuration"],
                     "placement_m": instance["transform"],
                     "material": {"name": None, "source": "Not assigned from visual appearance"},
                     "surface": {"name": "Unassigned", "solar_absorptance": None, "infrared_emittance": None, "source": None},
                     "triangles": triangles}
        if color is not None:
            component["appearance"] = {"color_rgb": color, "source": source}
        quality = topology(mesh)
        stats.append({"name": instance["name"], "instance": name, "triangles": len(triangles),
                      "vertices": len(mesh.vertices), "mesh_tables": face_count,
                      "color_rgb": color, "appearance_source": source, **quality})
        components.append(component)
    all_tables = {(stream, t.start) for stream in {s for s, _ in groups} for t in iter_tables(streams[stream])}
    if used_tables != all_tables:
        raise ValueError("Assembly contains unbound geometry tables.")
    validate({"schema_version": 1, "units": "m", "components": components})
    return configuration, components, stats


def import_sldasm(path):
    path = Path(path)
    if path.suffix.lower() != ".sldasm":
        raise ValueError("Expected a .SLDASM assembly.")
    data, streams, inventory = read_container(path)
    configuration, components, stats = decode_assembly(streams)
    warnings = ["Saved assembly tessellation only; exact B-rep and mate solving are not implemented.",
                "This reader supports the observed complete, visible flat-assembly cache profile; nested, flexible, hidden, suppressed, stale or simplified profiles are rejected.",
                "Saved component transforms are applied in meters. External part paths are never opened.",
                "CAD colors are appearance only: materials, coatings, absorptance and emittance remain unassigned.",
                "Independent CAD dimension comparison is pending. This import runs no exposure or thermal analysis."]
    for s in stats:
        if s["color_rgb"] is None:
            warnings.append(s["name"]+": appearance mapping unsupported; shown in neutral gray.")
        if any(s[k] for k in ("boundary_edges", "nonmanifold_edges", "inconsistent_winding_edges", "duplicate_faces")):
            warnings.append(s["name"]+": mesh topology has defects; review component quality counts.")
    checksum = hashlib.sha256(data).hexdigest()
    mass_properties, mass_warnings = cached_mass_records(streams.get("docProps/ISolidWorksInformation.xml"), "assembly-total")
    warnings.extend(mass_warnings)
    model = {"schema_version": 1, "units": "m", "source": {
        "type": "solidworks-native-assembly-saved-mesh", "name": path.name, "sha256": checksum,
        "configuration": configuration, "mesh_stream": "FaceTessellations/*", "coordinate_units": "meters",
        "metadata": {}, "materials": [], "material_assignments": [], "mass_properties": mass_properties},
        "import_warnings": warnings, "components": components}
    all_mesh = Mesh()
    for component in components:
        for triangle in component["triangles"]:
            all_mesh.add_triangle(*triangle)
    quality = {k: sum(s[k] for s in stats) for k in ("vertices", "triangles", "mesh_tables", "boundary_edges", "nonmanifold_edges", "inconsistent_winding_edges", "duplicate_faces", "connected_shells")}
    quality.update(dimensions_mm=[x*1000 for x in all_mesh.dimensions()],
                   signed_shell_volumes_m3=[v for s in stats for v in s["signed_shell_volumes_m3"]],
                   surface_area_m2=sum(triangle_geometry(t)[0] for c in components for t in c["triangles"]),
                   all_block_crcs_verified=True, coordinate_weld_tolerance_m=1e-9)
    inspection = {"source_file": path.name, "source_sha256": checksum,
                  "status": "saved assembly components, placements and supported appearances decoded",
                  "mesh": quality, "components": stats, "configuration": configuration,
                  "materials": [], "material_assignments": [], "mass_properties": mass_properties, "streams": inventory,
                  "warnings": warnings, "independent_CAD_comparison": "pending"}
    preview = streams.get("PreviewPNG")
    return model, inspection, preview if preview and preview.startswith(PNG_MAGIC) else None
