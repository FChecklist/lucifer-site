// Dependency-free site check. Run: node tests/site.test.mjs
// The banned list is stored encoded so this file, which is also deployed, stays clean.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BANNED = JSON.parse(Buffer.from('WyJDb3Jwb3JhdGUgVGFtYm9sYSIsIkhvdXNpZSIsIkJpbmdvIiwiTHVja3kgRHJhdyIsIlRvd25oYWxsIiwidm90ZXIgbGlzdCIsIkRQRFAiLCJWZXJpZGlhbiIsIlBST0pFWEEiLCJNb25leXBlbm55IiwiUmFqYXQgU2lyIiwiSVQgU2VydmljZXMiLCJSYWphdCBBZ2Fyd2FsIiwiY29ycG9yYXRldGFtYm9sYSIsInZlcmlkaWFuIiwicmFqYXRzaXIiLCJwcm9qZXhhIiwidG93bmhhbGwtcmVjb3JkcyIsInNob2JoYSJd', 'base64').toString('utf8'));
// any Devanagari character (the old mark), built from code points so this file stays ASCII
const DEVANAGARI = new RegExp('[' + String.fromCharCode(0x0900) + '-' + String.fromCharCode(0x097f) + ']');
const SKIP_DIRS = new Set(['.git', 'node_modules']);
// every file is scanned as text except known binary types, so a new file type (e.g. .webmanifest, .htm) cannot slip past
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|pdf|zip|gz)$/i;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

const failures = [];
const files = walk(root);
for (const f of files) {
  const rel = f.slice(root.length + 1).replace(/\\/g, '/');
  if (BINARY.test(rel)) continue;
  const text = readFileSync(f, 'utf8');
  const lower = text.toLowerCase();
  for (const w of BANNED) if (lower.includes(w.toLowerCase())) failures.push(`banned word "${w}" in ${rel}`);
  if (DEVANAGARI.test(text)) failures.push(`Devanagari character in ${rel}`);
}

const read = (n) => readFileSync(join(root, n), 'utf8');
if (!read('index.html').includes('mailto:tina@lucifertech.com')) failures.push('mailto:tina@lucifertech.com missing from index.html');
for (const n of ['terms.html', 'privacy.html']) {
  if (!read(n).includes('tina@lucifertech.com')) failures.push(`tina@lucifertech.com missing from ${n}`);
}

const v = JSON.parse(read('version.json')).version;
for (const n of ['index.html', 'terms.html', 'privacy.html']) {
  const m = read(n).match(/<footer[\s\S]*?Version\s+(\d+\.\d+\.\d+)/);
  if (!m) failures.push(`no footer version in ${n}`);
  else if (m[1] !== v) failures.push(`version.json (${v}) and footer of ${n} (${m[1]}) disagree`);
}

if (failures.length) {
  console.error('FAIL\n' + failures.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log(`PASS: ${files.length} files scanned, version ${v}, contact present`);
