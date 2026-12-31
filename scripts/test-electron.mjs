import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, symlinkSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { stageSpecSource } from './stage-spec.mjs';
import { pnpmSpawn, spawnFailureMessage, spawnSignalMessage } from './pnpm-command.mjs';
import { stagedAppSource } from './staged-app.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const host = process.env.ZCC_HOST_REPO && resolve(process.env.ZCC_HOST_REPO);
if (!host || !existsSync(join(host, 'e2e/fixtures/app.ts'))) throw Error('Set ZCC_HOST_REPO to a Zana checkout for built Electron integration tests.');
if (!existsSync(join(root, 'dist/plugin/package.json'))) throw Error('Run npm run build && npm run package first.');
const staged = mkdtempSync(join(host, 'e2e/external-salesforce-'));
const overlay = join(staged, 'plugins'); mkdirSync(overlay);
try {
  // Install through the real public CLI before exposing the app fixture. Custom
  // integration fixtures may supply a sandbox-specific Salesforce runtime.
  writeFileSync(join(staged, 'app.ts'), stagedAppSource(root, host));
  for (const dir of readdirSync(join(host, 'plugins'), { withFileTypes: true })) {
    if (dir.isDirectory() && dir.name !== 'salesforce') symlinkSync(join(host, 'plugins', dir.name), join(overlay, dir.name), 'junction');
  }
  symlinkSync(join(root, 'dist/plugin'), join(overlay, 'salesforce'), 'junction');
  for (const name of readdirSync(join(root, 'e2e')).filter(name => name.endsWith('.spec.ts'))) {
    let source = readFileSync(join(root, 'e2e', name), 'utf8');
    source = stageSpecSource(source, root, host);
    writeFileSync(join(staged, name), source);
  }
  let pnpm;
  try {
    pnpm = pnpmSpawn(['test:e2e', '--', staged, ...process.argv.slice(2)]);
  } catch (error) {
    console.error(error.message);
  }
  if (pnpm) {
    const run = spawnSync(pnpm.command, pnpm.args, { ...pnpm.options, cwd: host, stdio: 'inherit', env: { ...process.env, ZCC_BUNDLED_PLUGINS_DIR: overlay, SALESFORCE_PLUGIN_RUNTIME: join(root, 'dist/plugin') } });
    if (run.error) console.error(spawnFailureMessage(run.error));
    else if (spawnSignalMessage(run)) console.error(spawnSignalMessage(run));
    process.exitCode = run.status ?? 1;
  } else process.exitCode = 1;
} finally { rmSync(staged, { recursive: true, force: true }); }
