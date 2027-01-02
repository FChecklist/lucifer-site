// Dependency-free site check. Run: node tests/site.test.mjs
// The banned list is stored encoded so this file, which is also deployed, stays clean.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BANNED = JSON.parse(Buffer.from('WyJDb3Jwb3JhdGUgVGFtYm9sYSIsIkhvdXNpZSIsIkJpbmdvIiwiTHVja3kgRHJhdyIsIlRvd25oYWxsIiwidm90ZXIgbGlzdCIsIkRQRFAiLCJWZXJpZGlhbiIsIlBST0pFWEEiLCJNb25leXBlbm55IiwiUmFqYXQgU2lyIiwiSVQgU2VydmljZXMiLCJSYWphdCBBZ2Fyd2FsIiwiY29ycG9yYXRldGFtYm9sYSIsInZlcmlkaWFuIiwicmFqYXRzaXIiLCJwcm9qZXhhIiwidG93bmhhbGwtcmVjb3JkcyIsInNob2JoYSJd', 'base64').toString('utf8'));
// any Devanagari character (the old mark), built from code points so this file stays ASCII
const DEVANAGARI = new RegExp('[' + String.fromCharCode(0x0900) + '-' + String.fromCharCode(0x097f) + ']');
// the 139 mark: U+0967 U+0969 U+096F, the only Devanagari allowed
const MARK = String.fromCharCode(0x0967, 0x0969, 0x096f);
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
  if (DEVANAGARI.test(text.split(MARK).join(''))) failures.push(`Devanagari character other than the 139 mark in ${rel}`);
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

// the 139 mark: exactly once per served page, in an aria-hidden lang="hi" element, no Latin 139 beside it
const PAGES = files.map((f) => f.slice(root.length + 1).replaceAll('\\', '/')).filter((r) => /\.html?$/i.test(r));
if (PAGES.length < 3) failures.push('expected at least 3 HTML pages, found ' + PAGES.length);
for (const n of PAGES) {
  const h = read(n);
  const count = h.split(MARK).length - 1;
  if (count !== 1) { failures.push(`139 mark appears ${count} times in ${n}, expected 1`); continue; }
  const m = h.match(new RegExp('<(\\w+)([^>]*)>\\s*' + MARK + '\\s*</\\1>'));
  if (!m) { failures.push(`139 mark in ${n} is not alone in its own element`); continue; }
  if (!/aria-hidden="true"/.test(m[2])) failures.push(`139 mark in ${n} lacks aria-hidden="true"`);
  if (!/lang="hi"/.test(m[2])) failures.push(`139 mark in ${n} lacks lang="hi"`);
  if (!/class="mark139"/.test(m[2])) failures.push(`139 mark in ${n} lacks class mark139`);
  const i = h.indexOf(MARK);
  // visible text directly before the element and after it (text nodes only, not attribute values)
  const before = h.slice(0, i).replace(/^[\s\S]*>/, '').slice(-40);
  const after = h.slice(h.indexOf('</', i) + 7).replace(/<[\s\S]*$/, '').slice(0, 40);
  const prevText = h.slice(0, h.lastIndexOf('<', i)).replace(/<[^>]*>/g, '|').split('|').filter(Boolean).pop() || '';
  if (/139/.test(before + after + prevText.slice(-40)))failures.push(`Latin 139 next to the mark in ${n}`);
  if (/<a[^>]*>[^<]*<span[^>]*mark139/.test(h) || /title=/.test(m[2])) failures.push(`139 mark in ${n} has a link or tooltip`);
}
// no e-mail templates in this repo (static site)

// customer text: third person only, Florida focus, no unproven size or coverage claims
for (const n of ['index.html', 'terms.html', 'privacy.html', 'llms.txt']) {
  const raw = read(n);
  const text = raw.replace(/<!--[\s\S]*?-->/g, ' ');
  if (/\b(we|our|us)\b/.test(text) || /\b(We|Our)\b/.test(text)) failures.push(`first person (we/our/us) in ${n}`);
  if (/50\+|50 states|over 50/i.test(text)) failures.push(`unproven team-size or coverage claim in ${n}`);
}
if (!read('index.html').includes('Florida') || !read('llms.txt').includes('Florida')) failures.push('Florida focus missing');

if (failures.length) {
  console.error('FAIL\n' + failures.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log(`PASS: ${files.length} files scanned, version ${v}, contact present`);
