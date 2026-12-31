import { describe, expect, it } from 'vitest';
import { patchToolkitSpawn } from '../scripts/build-toolkit.mjs';
import { resolveToolkitLaunch } from '../scripts/toolkit-windows-launch.mjs';

import { resolveWindowsSf, type ResolverFs } from '../lib/sf-windows-resolver.js';

const fakeFs = (files: string[], dirs: Record<string, string[]> = {}, texts: Record<string, string> = {}): ResolverFs => {
  const set = new Set(files.map(f => f.toLowerCase()));
  return { isFile: f => set.has(f.toLowerCase()), readdir: d => dirs[d] ?? [], readText: f => texts[f] ?? '' };
};
const win = (files: string[], env: Record<string, string> = {}, fs = fakeFs(files)) => ({
  platform: 'win32', env: { PATH: 'C:\\sf\\bin', PATHEXT: '.COM;.EXE;.BAT;.CMD', ...env },
  exists: (f: string) => fs.isFile(f), resolveSf: (e: NodeJS.ProcessEnv) => resolveWindowsSf(e, fs)
});
const INSTALLER = ['C:\\sf\\bin\\sf.cmd', 'C:\\sf\\client\\bin\\node.exe', 'C:\\sf\\client\\bin\\run.js'];

describe('resolveToolkitLaunch', () => {
  it('leaves POSIX launches untouched', () => {
    expect(resolveToolkitLaunch('sf', ['--version'], { platform: 'linux' })).toEqual({ command: 'sf', args: ['--version'], shell: false, env: undefined, verbatim: undefined });
  });

  it('keeps plain .exe tools such as java and python', () => {
    expect(resolveToolkitLaunch('java', ['-version'], win(['C:\\sf\\bin\\java.exe']))).toMatchObject({ command: 'C:\\sf\\bin\\java.EXE', args: ['-version'], shell: false });
  });

  it('uses an absolute path for tools and skips relative batch shims', () => {
    const opts = win(['local\\python.cmd', 'C:\\Program Files\\Python\\python.exe'], { PATH: 'local;"C:\\Program Files\\Python"' });
    expect(resolveToolkitLaunch('python', ['--version'], opts)).toMatchObject({ command: 'C:\\Program Files\\Python\\python.EXE', shell: false });
  });

  it('keeps an unresolvable command so the caller still sees ENOENT', () => {
    expect(resolveToolkitLaunch('sf', ['--version'], win([]))).toMatchObject({ command: 'sf', shell: false });
  });

  it('runs the installer client with the SF_BINPATH its shim sets, merged with the parent environment', () => {
    expect(resolveToolkitLaunch('sf', ['plugins', 'inspect'], win(INSTALLER, { KEEP: 'me' }))).toEqual({
      command: 'C:\\sf\\client\\bin\\node.exe', args: ['--no-deprecation', 'C:\\sf\\client\\bin\\run.js', 'plugins', 'inspect'], shell: false, verbatim: undefined,
      env: { PATH: 'C:\\sf\\bin', PATHEXT: '.COM;.EXE;.BAT;.CMD', KEEP: 'me', SF_BINPATH: 'C:\\sf\\bin\\sf.cmd' }
    });
  });

  it('follows the auto-updater to the staged client and passes SF_REDIRECTED and SF_BINPATH', () => {
    const local = 'C:\\Users\\me\\AppData\\Local', client = `${local}\\sf\\client`;
    const files = [...INSTALLER, `${client}\\bin\\sf.cmd`, `${client}\\2.153.5-abc\\bin\\node.exe`, `${client}\\2.153.5-abc\\bin\\run.js`];
    const fs = fakeFs(files, { [client]: ['bin', '2.153.5-abc'] });
    const launch = resolveToolkitLaunch('sf', ['--version'], win(files, { LOCALAPPDATA: local }, fs));
    expect(launch.command).toBe(`${client}\\2.153.5-abc\\bin\\node.exe`);
    expect(launch.args).toEqual(['--no-deprecation', `${client}\\2.153.5-abc\\bin\\run.js`, '--version']);
    expect(launch.env).toMatchObject({ LOCALAPPDATA: local, PATH: 'C:\\sf\\bin', SF_REDIRECTED: '1', SF_BINPATH: `${client}\\bin\\sf` });
  });

  it('runs the npm layout with the node.exe on PATH and no extra environment', () => {
    const run = 'C:\\npm\\node_modules\\@salesforce\\cli\\bin\\run.js';
    const launch = resolveToolkitLaunch('sf', ['x'], win(['C:\\npm\\sf.cmd', run, 'C:\\node\\node.exe'], { PATH: 'C:\\npm;C:\\node' }));
    expect(launch).toMatchObject({ command: 'C:\\node\\node.exe', args: ['--no-deprecation', run, 'x'], shell: false, env: undefined });
  });

  it('launches a plain-argument batch file through cmd.exe /d /s /c', () => {
    const opts = win(['C:\\Program Files\\tool\\tool.cmd'], { PATH: 'C:\\Program Files\\tool' });
    expect(resolveToolkitLaunch('tool', ['--flag=1', 'a\\b.txt'], opts)).toEqual({
      command: 'cmd.exe', args: ['/d', '/s', '/c', '""C:\\Program Files\\tool\\tool.CMD" --flag=1 a\\b.txt"'], shell: false, env: undefined, verbatim: true
    });
  });

  it('resolves the system interpreter even when PATH is limited to fixtures', () => {
    const opts = win(['C:\\sf\\bin\\python.cmd'], { SYSTEMROOT: 'C:\\Windows' });
    expect(resolveToolkitLaunch('python', ['--version'], opts).command).toBe('C:\\Windows\\System32\\cmd.exe');
  });

  it('fails clearly instead of quoting unsafe batch arguments or paths', () => {
    const opts = win(['C:\\tool\\tool.cmd'], { PATH: 'C:\\tool' });
    for (const arg of ['a b', '100%', 'x&y', 'say "hi"', '!x']) expect(() => resolveToolkitLaunch('tool', [arg], opts)).toThrow('Cannot start tool safely');
    expect(() => resolveToolkitLaunch('tool', [], win(['C:\\a&b\\tool.cmd'], { PATH: 'C:\\a&b' }))).toThrow('Cannot start tool safely');
  });
});

describe('patchToolkitSpawn', () => {
  const spawnCall = 'const child = spawn(command, args, {\n      cwd: options.cwd ?? context.cwd,\n      shell: false,\n      detached: process.platform !== "win32",\n      stdio: ["ignore", "pipe", "pipe"]\n    });';
  it('routes the process executor through the launcher and imports it', () => {
    const out = patchToolkitSpawn(`import x from "y";\n${spawnCall}`, '/p/toolkit-windows-launch.mjs');
    expect(out).toContain('import { resolveToolkitLaunch as __zccLaunch } from "/p/toolkit-windows-launch.mjs";');
    expect(out).toContain('const __zccL = __zccLaunch(command, args); const child = spawn(__zccL.command, __zccL.args, {');
    expect(out).toContain('shell: __zccL.shell, env: __zccL.env, windowsVerbatimArguments: __zccL.verbatim,');
    expect(out).not.toContain('shell: false');
  });
  it('fails loudly when the vendored spawn call changed or repeats', () => {
    expect(() => patchToolkitSpawn('nothing here', '/p/x.mjs')).toThrow('spawn contract changed');
    expect(() => patchToolkitSpawn(`${spawnCall}\n${spawnCall}`, '/p/x.mjs')).toThrow('spawn contract changed');
  });
});
