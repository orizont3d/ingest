// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// Kept apart from crs.ts so the sentences (messages.ts) do not pull proj4 in.
/** Names for the sentences ("Known: ..."). UTM zones are generated, so only the fixed codes are listed here. */
export const SUPPORTED: Record<number, string> = {
  4326: 'WGS 84', 4258: 'ETRS89 (lon / lat)', 3857: 'Web Mercator', 3844: 'Stereo 70 (Romania)', 3035: 'ETRS89 / LAEA Europe',
  32634: 'WGS 84 / UTM 34N', 32635: 'WGS 84 / UTM 35N', 25834: 'ETRS89 / UTM 34N', 25835: 'ETRS89 / UTM 35N',
};
