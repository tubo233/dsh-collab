import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const libDir = join(root, 'lib');
const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc');

rmSync(libDir, { recursive: true, force: true });
mkdirSync(libDir, { recursive: true });

// 1. Emit declarations for server + core + client
execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.json', '--emitDeclarationOnly'], {
  cwd: root,
  stdio: 'inherit',
});
execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.client.json', '--emitDeclarationOnly'], {
  cwd: root,
  stdio: 'inherit',
});

// 2. Bundle server entry (Node ESM)
await build({
  entryPoints: [join(root, 'src', 'server', 'index.ts')],
  outfile: join(libDir, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  external: ['node:*', '@deepseek-ai/*'],
  sourcemap: false,
  minify: false,
  logLevel: 'info',
});

// 3. Bundle client entry (CJS wrapped in DSH window.__ModuleLoader__.load)
const clientRes = await build({
  entryPoints: [join(root, 'src', 'client', 'index.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'],
  loader: { '.css': 'text' },
  sourcemap: false,
  minify: false,
  logLevel: 'info',
});

const cjsCode = clientRes.outputFiles[0]?.text ?? '';
const tokensCssPath = join(root, 'src', 'client', 'tokens.css');
const tokensCss = existsSync(tokensCssPath) ? readFileSync(tokensCssPath, 'utf8') : '';

const wrappedClient = `window.__ModuleLoader__.load({
  id: "@tubo233/dsh-collab",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    if (typeof document !== "undefined" && document.querySelector('style[data-plugin="@tubo233/dsh-collab"]') === null) {
      var styleTag = document.createElement("style");
      styleTag.dataset.plugin = "@tubo233/dsh-collab";
      styleTag.textContent = ${JSON.stringify(tokensCss)};
      document.head.appendChild(styleTag);
    }
    (function() {
${cjsCode}
    })();
    return module.exports;
  }
});
`;

writeFileSync(join(libDir, 'client.js'), wrappedClient, 'utf8');
console.log('Built lib/index.js and lib/client.js successfully.');
