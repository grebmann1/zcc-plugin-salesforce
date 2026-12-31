import { copyFileSync, linkSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Install a fake `sf` CLI into `bin` (a PATH directory).
 *
 * `source` is Node (CommonJS) source for the CLI body, without a shebang.
 * It can use `FAKE_SF_BIN` (the `bin` folder). Use that instead of `__dirname`,
 * which is a different folder in the Windows layout.
 *
 * - POSIX: one executable file `bin/sf` with a `#!<node>` shebang.
 * - Windows cannot run an extensionless shebang script, and the plugin's
 *   resolver only accepts the shapes a real install has. So this writes the
 *   npm layout: `bin/sf.cmd`, `bin/node_modules/@salesforce/cli/bin/run.js`
 *   (the body) and `bin/node.exe` (a link to the running Node). The plugin
 *   then launches `node.exe run.js ...` with no shell, exactly as for a real
 *   npm install. `sf.cmd` is never executed; it only marks the layout.
 */
export function installFakeSf(bin: string, source: string, options: { mode?: number } = {}): void {
  // The CLI body can read its bin folder from FAKE_SF_BIN (its own __dirname is not the bin folder on Windows).
  const body = `const FAKE_SF_BIN = ${JSON.stringify(bin)};\n${source.replace(/^\r?\n/, '')}`;
  mkdirSync(bin, { recursive: true });
  if (process.platform !== 'win32') {
    writeFileSync(join(bin, 'sf'), `#!${process.execPath}\n${body}`, { mode: options.mode ?? 0o700 });
    return;
  }
  const run = join(bin, 'node_modules', '@salesforce', 'cli', 'bin', 'run.js');
  mkdirSync(dirname(run), { recursive: true });
  writeFileSync(run, body);
  writeFileSync(join(bin, 'sf.cmd'), '@echo off\r\n"%~dp0node.exe" --no-deprecation "%~dp0node_modules\\@salesforce\\cli\\bin\\run.js" %*\r\n');
  const node = join(bin, 'node.exe');
  try { linkSync(process.execPath, node); } catch { copyFileSync(process.execPath, node); }
}
