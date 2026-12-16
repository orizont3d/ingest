# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-25

First public release.

### Added

- `ingest(bytes, fileName, options)` for GeoJSON, CSV with coordinates, GPX, KML, KMZ, WKT, and Shapefile or other supported files inside a zip.
- Content sniffing against the extension, with HTML, SVG, scripts and binaries refused.
- Reprojection to WGS 84 with proj4 for a short list of systems the reader can name with certainty (WGS 84, ETRS89, Web Mercator, Stereo 70, every UTM zone of WGS 84, UTM zones 28 to 38 of ETRS89, LAEA Europe), plus definitions the caller supplies.
- Limits on file size, feature count, columns, text length, nesting, and zip entries, ratio and unpacked size.
- Issues reported with codes and as sentences in English, with an optional Romanian dictionary.
- Optional Web Worker (`@orizont3d/ingest/worker`) and promise client.
- Optional automatic style as plain JSON (`@orizont3d/ingest/maplibre`).

[0.1.0]: https://github.com/orizont3d/ingest/releases/tag/v0.1.0
