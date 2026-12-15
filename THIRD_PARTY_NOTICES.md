# Third-party reader

The files in spacecad/_vendor/sldprt are derived from:

- Project: sldprt-export
- Author/copyright: Copyright (c) 2026 XRTC5
- License: MIT; full text in spacecad/_vendor/sldprt/LICENSE
- Source: https://github.com/XRTC5/sldprt-export
- Pinned revision: 31d3b5a9b115d9cbfc19bbf10906fcc29e8e3c57
- Source files: blocks.py, mesh.py, savedmesh.py

Local change to blocks.py: bound decompression, reject incomplete streams and length mismatches, accept correctly encoded empty streams, and verify stored-payload fallback. Other validation and metadata handling live in our native importer.

The upstream reader credits container-format documentation by the cadmpeg project, licensed CC BY 4.0:
https://github.com/cadmpeg/cadmpeg/blob/main/docs/formats/sldprt.md

The project uses the published container and triangle-strip layout through the MIT implementation. Upstream attribution and its comments have been retained. Third-party licenses do not select a license for this project's original code.

## Assembly format documentation

The original spacecad/assembly.py implementation uses format facts about the assembly XML graph, row-vector transforms, packed COLORREF colors, MFC strings and visual-property payload framing from cadmpeg contributors' SLDPRT format documentation, section 8 and section 11:
https://github.com/cadmpeg/cadmpeg/blob/main/docs/formats/sldprt.md

Documentation license: Creative Commons Attribution 4.0 International (CC BY 4.0):
https://creativecommons.org/licenses/by/4.0/

## NASA GMAT validation evidence

spacecad/validation retains local NASA GMAT R2026a output, our input scripts/startup configurations and a copy of its NAIF planetary-constants kernel with explicit controlled Earth/Sun radius overrides for the matched comparison. The kernel's original header/attribution is retained. The GMAT executable and full data distribution are not redistributed in this repository. Official release: https://sourceforge.net/projects/gmat/files/GMAT/GMAT-R2026a/ . NASA catalog: https://software.nasa.gov/software/GSC-19468-1 . These references and measured comparisons do not imply NASA endorsement or hardware qualification.

Accessed 2026-11-17. This project implements a bounded subset independently; the component tessellation directory/group profile was additionally inspected from the user's local Piston.SLDASM. The documentation has not been redistributed or modified here. No endorsement by the documentation authors is implied.

## IAU 1980 nutation coefficients

The numeric 106-term series in spacecad/iau1980.json and the matching JavaScript table come from NASA GMAT R2026a application/data/planetary_coeff/NUTATION.DAT. Copyright 2002–2026 United States Government as represented by NASA. Distributed under Apache License 2.0; see spacecad/GMAT-DATA-LICENSE.txt. The app uses these numbers in independently implemented pole calculations; the provenance file records the original file hash. GMAT executable binaries are not distributed.

## Portable Windows bundle

The Windows release bundles CPython and the app's pinned Python dependencies. The build copies their license notices into the portable folder. The pywebview package includes redistributable Microsoft Edge WebView2 SDK libraries. Their license and notices are from the official NuGet package Microsoft.Web.WebView2 1.0.3856.49 and are retained verbatim under tools/desktop-licenses. The app uses the system WebView2 Runtime.

- SDK package: https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3856.49
- Python build dependencies: requirements-desktop.txt
