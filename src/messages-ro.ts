// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// The Romanian sentences for every issue (optional: import it only if you need it).
import { knownCrsList, type MessageDict } from './messages.js';

const plural = (n: number | undefined, one: string, many: string) => (n === 1 ? one : many);
const MB = (b: string | undefined) => `${Math.round(Number(b ?? 0) / 1048576)} MB`;
const num = (n: number | undefined) => Number(n ?? 0).toLocaleString('ro-RO');

/** The Romanian sentences for every issue code; pass it to `describeIssue` or `describeAll`. */
export const messagesRo: MessageDict = {
  EMPTY: () => 'Fișierul este gol.',
  TOO_BIG: (i) => (i.detail === 'memory' ? 'Fișierul e prea mare pentru a fi deschis aici. Convertește-l la PMTiles sau GeoParquet și folosește un link.' : `Fișierul depășește ${MB(i.detail)}. Taie-l sau convertește-l la PMTiles (ogr2ogr, apoi pmtiles).`),
  EXTENSION: (i) => `Fișierele .${i.detail} nu sunt acceptate. Folosește GeoJSON, CSV, GPX, KML, WKT sau Shapefile în zip.`,
  TYPE_MISMATCH: () => 'Conținutul fișierului nu corespunde numelui, deci nu a fost deschis.',
  UNSUPPORTED_FORMAT: (i) => `${i.detail} nu este încă acceptat. Exportă-l ca GeoJSON sau Shapefile în zip (ogr2ogr -f GeoJSON out.geojson in).`,
  NOT_DATA: (i) => (i.detail === 'utf16' ? 'Fișierul e salvat ca text UTF-16. Salvează-l ca UTF-8 (în Excel: "CSV UTF-8") și încearcă din nou.' : 'Nu este un fișier de date (pare pagină web, imagine, program sau date binare), deci nu a fost deschis.'),
  JSON_INVALID: (i) => `JSON-ul nu este valid${i.detail ? ` (${i.detail})` : ''}.`,
  JSON_DEPTH: () => 'Fișierul îmbrică datele prea adânc pentru un strat de hartă.',
  XML_INVALID: (i) => `XML-ul nu este valid sau nu este formatul declarat${i.detail ? ` (${i.detail})` : ''}.`,
  XML_DOCTYPE: () => 'Fișierul declară DTD sau entități, pe care acest cititor nu le citește. Reexportă-l fără ele.',
  ZIP_INVALID: () => 'Zip-ul nu poate fi deschis (deteriorat sau cu parolă).',
  ZIP_TOO_MANY: (i) => `Zip-ul are mai mult de ${i.n} intrări.`,
  ZIP_BOMB: () => 'Zip-ul s-ar dezarhiva în mult mai multe date decât e permis, deci nu a fost deschis.',
  ZIP_PATH: () => 'Zip-ul are o intrare cu cale nesigură, deci nu a fost deschis.',
  ZIP_NO_DATA: () => 'Zip-ul nu conține .shp, GeoJSON, KML, GPX sau CSV.',
  SHP_INVALID: (i) => `Shapefile-ul este deteriorat (${i.detail}).`,
  SHP_NO_PRJ: () => 'Zip-ul nu are fișier .prj, deci sistemul de coordonate e necunoscut. Adaugă .prj sau alege sistemul de coordonate.',
  DBF_INVALID: () => 'Tabelul de atribute (.dbf) este deteriorat.',
  DBF_ENCODING: (i) => `Fără fișier .cpg: textul a fost citit ca ${i.detail}. Verifică diacriticele.`,
  CRS_UNKNOWN: (i) => `Sistemul de coordonate nu poate fi aflat (${i.detail ?? 'nespecificat'}). Alege-l sau exportă în WGS 84. Cunoscute: ${knownCrsList}, plus orice zonă UTM.`,
  CRS_UNSUPPORTED: (i) => `${i.detail} nu este acceptat: alt datum, iar o ghicire greșită ar muta datele. Reexportă în WGS 84 sau Stereo 70 (EPSG:3844).`,
  CRS_NEEDED: (i) => (i.detail === 'stereo70' ? 'Coordonatele nu sunt longitudine / latitudine, dar se potrivesc cu Stereo 70 (EPSG:3844, metri) pentru România. Alege EPSG:3844 și încearcă din nou; datele nu sunt mutate până atunci.' : 'Coordonatele nu sunt longitudine / latitudine valide și nu e indicat sistemul. Alege-l.'),
  CRS_SUGGEST: () => 'Stereo 70 reproiectat cu o transformare cu 7 parametri (aprox. 1 m).',
  CRS_OUT_OF_RANGE: (i) => `După reproiectare din ${i.detail}, nicio coordonată nu cade pe Pământ. Sistemul e probabil greșit. Alege altul.`,
  CRS_AXES: (i) => (i.detail === 'check' ? 'Coloana x a fost citită ca est, y ca nord. Dacă x al tău e nordul, inversează axele și verifică dacă stratul e unde te aștepți.' : `Cu ${i.detail} datele cad în afara României. Axele pot fi inversate (nord primul). Încearcă inversarea lor.`),
  CSV_NO_COORDS: (i) => `Nu am găsit coloane de coordonate (coloane: ${i.detail}). Numește-le lat și lon sau alege-le. Adresele nu se transformă în locuri.`,
  CSV_BAD_ROWS: (i) => `${num(i.n)} ${plural(i.n, 'rând nu are', 'rânduri nu au')} coordonate și ${plural(i.n, 'a fost sărit', 'au fost sărite')}.`,
  CSV_EMPTY: () => 'Tabelul nu are rânduri.',
  GEOM_INVALID: (i) => `${num(i.n)} ${plural(i.n, 'obiect are', 'obiecte au')} geometrie invalidă și ${plural(i.n, 'a fost lăsat', 'au fost lăsate')} afară.`,
  GEOM_REPAIRED: (i) => `${num(i.n)} inele sau părți au fost închise sau tăiate.`,
  GEOM_NULL: (i) => (i.detail ? `Nicio geometrie utilizabilă în ${num(i.n ?? 0)} obiecte.` : `${num(i.n)} ${plural(i.n, 'obiect nu are', 'obiecte nu au')} geometrie și ${plural(i.n, 'a fost sărit', 'au fost sărite')}.`),
  TOO_MANY: (i) => `Mai mult de ${num(i.n)} obiecte. Convertește la PMTiles sau împarte fișierul.`,
  COLUMNS_CUT: (i) => `${num(i.n)} coloane peste limita de ${i.detail ?? ''} au fost lăsate afară.`,
  TEXT_CUT: (i) => `${num(i.n)} valori lungi au fost scurtate pentru afișare.`,
  INTERNAL: () => 'Fișierul nu a putut fi citit.',
};
