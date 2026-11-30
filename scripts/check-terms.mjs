import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const clientDir = join(root, 'src', 'client');

// Forbidden internal jargon from specification §7.1 (must not appear in user-facing UI strings)
const BANNED_UI_TERMS = [
  /\bhost\s+agent\b/i,
  /\bfallback\s+chain\b/i,
  /\baccount\s+group\b/i,
  /\bprovider\s+profile\b/i,
  /\bworktree\b/i,
  /\bhandoff\b/i,
  /\bDAG\b/,
];

// Hardcoded color literals forbidden in TSX/TS client components (use CSS vars in tokens.css)
const HARDCODED_COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\s*\(/;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(clientDir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
const errors = [];

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);

  lines.forEach((line, idx) => {
    // Check string literals for banned user-facing jargon
    const strings = [...line.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
    for (const str of strings) {
      // Ignore CSS selectors, API paths, DOM attributes, and module ids
      if (str.startsWith('/api/') || str.startsWith('dsh-collab') || str.startsWith('--')) continue;
      for (const re of BANNED_UI_TERMS) {
        if (re.test(str)) {
          errors.push(`${file}:${idx + 1} banned UI jargon in string "${str}" (${re})`);
        }
      }
      if (HARDCODED_COLOR.test(str)) {
        errors.push(`${file}:${idx + 1} hardcoded color in TS/TSX string "${str}" (move to tokens.css)`);
      }
    }
  });
}

if (errors.length > 0) {
  console.error('UI term/color check failed:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`check:terms passed (${files.length} client files scanned, 0 violations).`);
