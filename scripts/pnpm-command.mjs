import { existsSync } from 'node:fs';
import { basename, delimiter, dirname, join } from 'node:path';

// Quote one argument for cmd.exe. Only used when no JS entry for pnpm can be found.
// Callers must first refuse arguments cmd.exe cannot carry safely (see UNSAFE_ARG).
export function quoteCmdArg(arg) {
  const text = String(arg);
  if (text !== '' && !/[\s"&|<>^%()!]/.test(text)) return text;
  return `"${text.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

// cmd.exe cannot escape `%` (or reliably `!`, `^`, `"`), so such arguments are refused, not quoted.
const UNSAFE_ARG = /["%^!\r\n\0]/;

function pnpmEntryFromEnv(env) {
  const entry = env.npm_execpath;
  return entry && /^pnpm(?:\.[cm]?js)?$/i.test(basename(entry.replaceAll('\\', '/'))) ? entry : undefined;
}

// On Windows `pnpm` is a `pnpm.cmd` shim, which cannot be spawned without a shell.
// Find the JS entry the shim launches so it can be run with node directly.
function pnpmEntryFromPath(env, exists) {
  for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)) {
    // A standalone pnpm install (installer, winget) has pnpm.exe and no pnpm.cmd.
    const exe = join(dir, 'pnpm.exe');
    if (exists(exe)) return { exe };
    if (!exists(join(dir, 'pnpm.cmd'))) continue;
    for (const entry of [join(dir, 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'), join(dirname(dir), 'node_modules', 'pnpm', 'bin', 'pnpm.cjs')]) {
      if (exists(entry)) return { entry };
    }
  }
  return undefined;
}

/**
 * Build the spawnSync arguments for `pnpm <args>`.
 * POSIX: unchanged (`pnpm` on PATH). Win32: run pnpm's JS entry with node (no shell,
 * so paths with spaces stay intact); pnpm.exe is spawned directly; last resort is pnpm.cmd through a shell with every
 * argument quoted for cmd.exe.
 */
export function pnpmSpawn(args, { platform = process.platform, env = process.env, execPath = process.execPath, exists = existsSync } = {}) {
  if (platform !== 'win32') return { command: 'pnpm', args, options: {} };
  const envEntry = pnpmEntryFromEnv(env);
  if (envEntry) return { command: execPath, args: [envEntry, ...args], options: {} };
  const found = pnpmEntryFromPath(env, exists);
  if (found?.exe) return { command: found.exe, args, options: {} };
  if (found?.entry) return { command: execPath, args: [found.entry, ...args], options: {} };
  if (args.some(arg => UNSAFE_ARG.test(String(arg)))) {
    throw Error('Cannot start pnpm safely on Windows: it is a batch file and an argument contains a control character or one of % ! ^ " that cmd.exe cannot pass through. Install a standalone pnpm (pnpm.exe) or remove the character.');
  }
  return { command: 'pnpm.cmd', args: args.map(quoteCmdArg), options: { shell: true } };
}

/** Message for a spawn that ended without an exit code, or undefined when there is nothing to say. */
export function spawnSignalMessage(run) {
  return run && run.status === null && !run.error && run.signal ? `pnpm was stopped by signal ${run.signal}.` : undefined;
}

export function spawnFailureMessage(error) {
  if (!error) return undefined;
  const hint = error.code === 'ENOENT'
    ? ' Is pnpm installed and on PATH? (npm i -g pnpm, or enable it with corepack.)'
    : '';
  return `Could not run pnpm: ${error.message}.${hint}`;
}
