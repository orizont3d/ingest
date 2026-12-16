# Third-party notices

The reading, cleaning and reporting code is written for this package (MIT).

The coordinate transformations are done by proj4; the tests check them against independently computed reference values.

Runtime dependencies (all MIT, and their own dependencies are MIT too):

| Package | Version | License | Used for |
| --- | --- | --- | --- |
| proj4 | ^2.15 | MIT | Reprojection to WGS 84 |
| mgrs | 1.0.0 (dependency of proj4) | MIT | Pulled in by proj4 |
| wkt-parser | ^1.9 (dependency of proj4) | MIT | Pulled in by proj4 |
| fflate | ^0.8 | MIT | Opening zip files with limits checked first |

Development only: typescript (Apache-2.0), vitest (MIT), @types/node (MIT). They are not part of the published package.

The Code of Conduct is the Contributor Covenant 2.1 (CC BY 4.0), https://www.contributor-covenant.org.
