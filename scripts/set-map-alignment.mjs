// Revert the trial with: node scripts/set-map-alignment.mjs original
// Re-enable with: node scripts/set-map-alignment.mjs aligned
import { readFile, writeFile } from 'node:fs/promises';
const mode = process.argv[2];
if (!['original', 'aligned'].includes(mode)) throw new Error('Choose original or aligned.');
const file = new URL('../frontend/src/data/sectionAlignment.json', import.meta.url);
const data = JSON.parse(await readFile(file, 'utf8'));
data.enabled = mode === 'aligned';
await writeFile(file, JSON.stringify(data, null, 2) + '\n');
console.log(`Old Cemetery alignment: ${data.enabled ? 'aligned trial' : 'original drawing'}. Vite updates automatically; rebuild frontend/dist if using the production build.`);
