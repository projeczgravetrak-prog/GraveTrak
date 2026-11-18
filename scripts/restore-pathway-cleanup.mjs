// Restore only this pathway trial, retaining the earlier section alignment.
// Add --check to validate the rollback without modifying any source files.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const backupRoot = path.join(root, 'data-backup');
const directory = path.resolve(root, process.argv[2] || '');
if (!directory.startsWith(backupRoot + path.sep) || !path.basename(directory).startsWith('pathway-cleanup-')) throw new Error('Choose a pathway-cleanup backup inside data-backup.');
const manifest = JSON.parse(await fs.readFile(path.join(directory, 'manifest.json'), 'utf8'));
const applied = JSON.parse(await fs.readFile(path.join(directory, 'applied.json'), 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const plan = [];
// Validate every file first. Refuse to overwrite any later user/code changes.
for (const row of applied.files) {
  const original = manifest.files.find(item => item.file === row.file);
  if (!original) throw new Error(`Missing original file: ${row.file}`);
  const target = path.resolve(root, row.file);
  if (!target.startsWith(path.join(root, 'frontend') + path.sep)) throw new Error('Unexpected restore target.');
  const source = path.resolve(directory, 'source', row.file);
  if (!source.startsWith(path.join(directory, 'source') + path.sep)) throw new Error('Unexpected backup source.');
  if (hash(await fs.readFile(source)) !== original.sha256) throw new Error(`Backup checksum mismatch: ${row.file}`);
  const current = hash(await fs.readFile(target));
  if (current === original.sha256) continue;
  if (current !== row.sha256) throw new Error(`Later changes detected in ${row.file}; review before restoring.`);
  plan.push({ source, target });
}
if (process.argv.includes('--check')) {
  console.log(`Rollback validated: ${plan.length} source files can be restored. No files changed.`);
} else {
  for (const item of plan) await fs.copyFile(item.source, item.target);
  console.log(`Restored ${plan.length} source files. Previous section alignment is retained. Vite reloads automatically; run npm run build in frontend if using production assets.`);
}
