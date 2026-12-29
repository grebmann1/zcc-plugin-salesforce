import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
export function checkPackage(root) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.name, '@zcc-ext/salesforce');
  assert.equal(pkg.zcc.server, './server.mjs');
  assert.equal(pkg.zcc.host, './dist/host.js');
  assert.deepEqual(pkg.imports, { '#salesforce-toolkit': './toolkit-runtime/sdk.mjs' }, 'Invalid toolkit binding');
  for (const key of ['scripts', 'dependencies', 'devDependencies', 'exports']) assert.equal(pkg[key], undefined, `Unexpected ${key}`);
  for (const path of [pkg.zcc.server, pkg.zcc.app, pkg.zcc.host, 'dist/host.meta.json', 'app.meta.json', 'server.meta.json', 'LICENSE', 'NOTICE', 'licenses/agentscript.txt', ...pkg.zcc.skills, ...pkg.zcc.extra.runtimeAssets, 'flow-visualizer/light.html', 'flow-visualizer/dark.html', 'playground/dist/index.html', 'toolkit-runtime/sdk.mjs', 'toolkit-runtime/code-worker.js', 'toolkit-runtime/emscripten-module.wasm', 'toolkit-runtime/THIRD_PARTY_NOTICES.md']) assert(existsSync(join(root, path)), `Missing ${path}`);
  function walk(dir) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      assert(!lstatSync(path).isSymbolicLink(), `Symlink ${path}`);
      assert(!['node_modules', '.git', '.env'].includes(item.name), `Unexpected ${path}`);
      if (item.isDirectory()) walk(path);
    }
  }
  walk(root);
  const meta = JSON.parse(readFileSync(join(root, 'dist/host.meta.json'), 'utf8'));
  assert.equal(meta.artifactDigest, createHash('sha256').update(readFileSync(join(root, pkg.zcc.host))).digest('hex'), 'Host artifact digest mismatch');
  return pkg;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  checkPackage(fileURLToPath(new URL('../dist/plugin', import.meta.url)));
  console.log('Release package is self-contained and includes all runtime assets');
}
