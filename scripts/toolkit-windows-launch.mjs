import { existsSync } from 'node:fs';
import { win32 } from 'node:path';
import { resolveWindowsSf } from '../lib/sf-windows-resolver.ts';

// Bundled into the toolkit runtime by scripts/build-toolkit.mjs. On Windows the
// Salesforce CLI is a `sf.cmd` shim, which Node cannot spawn without a shell. `sf` is
// resolved with the host plugin's own resolver (installer, staged client and npm layouts,
// run with the install's node.exe and no shell). `.exe` tools such as java and python
// spawn as before. POSIX is returned unchanged.

const UNSAFE_PATH = /["%&^|<>!\r\n\0]/;
const SAFE_ARG = /^[\w.:\\/=-]+$/;

function lookup(env, name) {
  const key = Object.keys(env).find(k => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : env[key];
}

function findOnPath(command, env, exists) {
  const exts = (lookup(env, 'PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const names = win32.extname(command) ? [command] : exts.map(ext => command + ext);
  const dirs = win32.isAbsolute(command) ? [''] : (lookup(env, 'PATH') || '').split(';')
    .map(dir => dir.trim().replace(/^"(.*)"$/, '$1')).filter(dir => win32.isAbsolute(dir));
  for (const dir of dirs) for (const name of names) {
    const candidate = dir ? win32.join(dir, name) : name;
    if (exists(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Launch description for `command args`: { command, args, shell, env, verbatim }.
 * `env` is undefined (inherit) unless a launch needs extra variables, and then it is
 * the parent environment plus those variables. Throws when a batch file would need
 * unsafe cmd.exe quoting.
 */
export function resolveToolkitLaunch(command, args, {
  platform = process.platform, env = process.env, exists = existsSync, resolveSf = resolveWindowsSf
} = {}) {
  const plain = { command, args, shell: false, env: undefined, verbatim: undefined };
  if (platform !== 'win32') return plain;
  if (/^sf(?:\.(?:cmd|exe))?$/i.test(command)) {
    const launch = resolveSf(env);
    if (launch) {
      return {
        command: launch.command, args: [...launch.args, ...args], shell: false,
        env: Object.keys(launch.env).length ? { ...env, ...launch.env } : undefined, verbatim: undefined
      };
    }
  }
  const found = findOnPath(command, env, exists);
  if (!found) return plain;
  if (!/\.(?:cmd|bat)$/i.test(found)) return { ...plain, command: found };
  // cmd.exe cannot escape `%`, so only simple values are passed; anything else fails clearly.
  if (UNSAFE_PATH.test(found) || args.some(arg => !SAFE_ARG.test(String(arg)))) {
    throw Error(`Cannot start ${command} safely on Windows: it is a batch file and its path or arguments need cmd.exe quoting.`);
  }
  const systemRoot = lookup(env, 'SystemRoot');
  const interpreter = systemRoot && win32.isAbsolute(systemRoot) ? win32.join(systemRoot, 'System32', 'cmd.exe') : 'cmd.exe';
  return { command: interpreter, args: ['/d', '/s', '/c', `""${found}" ${args.join(' ')}"`], shell: false, env: undefined, verbatim: true };
}
