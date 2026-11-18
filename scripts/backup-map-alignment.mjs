// Capture the original source and drawing coordinates before an alignment trial.
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila', dateStyle: 'short', timeStyle: 'medium', hour12: false }).format(new Date()).replace(/[^0-9]/g, '');
const label = process.argv[2] === 'pathways' ? 'pathway-cleanup' : 'map-alignment';
const directory = path.join(root, 'data-backup', `${label}-${stamp}`);
const files = [
  'frontend/src/api.js', 'frontend/src/data/cemeteryLayout.js',
  'frontend/src/data/oldCemeteryBoundary.json', 'frontend/anothermap.json',
  'frontend/src/pages/PublicMapPage.jsx',
  'frontend/src/components/admin/legacy/LegacyAdminWorkspace.jsx',
  'frontend/src/utils/shared/maps/mapGeometry.js', 'frontend/src/utils/shared/maps/savedSectionLayout.js',
  'frontend/src/data/landingCemeteryMaps.json', 'frontend/scripts/build-landing-maps.mjs',
  'frontend/src/data/sectionAlignment.json', 'frontend/src/utils/shared/maps/sectionAlignment.js',
  'frontend/src/utils/user/publicMapPresentation.js',
  'frontend/src/utils/shared/maps/pedestrianRouting.js',
];
const api = 'http://127.0.0.1:8000/api';
async function get(resource) {
  const response = await fetch(`${api}/${resource}`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${resource}: HTTP ${response.status}`);
  return response.json();
}
const [sections, pathways, rows] = await Promise.all([
  get('cemetery-sections/'), get('cemetery-pathways/'), get('burial-plots/?scope=active'),
]);
if (!Array.isArray(sections.features) || !Array.isArray(pathways.features) || !Array.isArray(rows)) throw new Error('Incomplete map data; backup not created.');
await mkdir(directory, { recursive: true });
const originals = [];
for (const name of files) {
  const bytes = await readFile(path.join(root, name));
  const destination = path.join(directory, 'source', name);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(path.join(root, name), destination);
  originals.push({ file: name, sha256: createHash('sha256').update(bytes).digest('hex') });
}
// Plot drawing fields only; omit occupant and burial details.
const plots = rows.map(row => Object.fromEntries(['id', 'plot_id', 'section_record', 'cemetery_code', 'latitude', 'longitude', 'location_description', 'plot_number'].map(key => [key, row[key]])));
for (const [name, data] of Object.entries({ sections, pathways, plots })) await writeFile(path.join(directory, `${name}.json`), JSON.stringify(data, null, 2));
await writeFile(path.join(directory, 'manifest.json'), JSON.stringify({ created: new Date().toISOString(), files: originals, sections: sections.features.length, pathways: pathways.features.length, plots: plots.length }, null, 2));
console.log(JSON.stringify({ backup: path.relative(root, directory), sourceFiles: originals.length, sections: sections.features.length, pathways: pathways.features.length, plots: plots.length }));
