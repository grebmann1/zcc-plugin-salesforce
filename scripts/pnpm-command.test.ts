import { describe, expect, it } from 'vitest';
import { pnpmSpawn, quoteCmdArg, spawnFailureMessage, spawnSignalMessage } from './pnpm-command.mjs';

const none = () => false;
describe('pnpmSpawn', () => {
  it('keeps the plain pnpm command on posix', () => {
    for (const platform of ['linux', 'darwin']) {
      expect(pnpmSpawn(['test:e2e', '--', '/tmp/a b'], { platform, env: {}, exists: none })).toEqual({ command: 'pnpm', args: ['test:e2e', '--', '/tmp/a b'], options: {} });
    }
  });
  it('runs pnpm\'s JS entry with node on win32 when launched by pnpm', () => {
    const env = { npm_execpath: 'C:\\pnpm\\bin\\pnpm.cjs' };
    expect(pnpmSpawn(['x', 'C:\\a b\\c'], { platform: 'win32', env, execPath: 'node.exe', exists: none }))
      .toEqual({ command: 'node.exe', args: ['C:\\pnpm\\bin\\pnpm.cjs', 'x', 'C:\\a b\\c'], options: {} });
  });
  it('ignores npm_execpath when it points at npm and resolves the pnpm.cmd shim from PATH', () => {
    const dir = 'C:\\npmbin';
    const sep = process.platform === 'win32' ? ';' : ':';
    const env = { npm_execpath: 'C:\\node\\npm-cli.js', PATH: ['C:\\other', dir].join(sep) };
    const exists = (p: string) => /pnpm\.cmd$|pnpm\.cjs$/.test(p);
    const out = pnpmSpawn(['x'], { platform: 'win32', env, execPath: 'node.exe', exists });
    expect(out.command).toBe('node.exe');
    expect(out.options).toEqual({});
    expect(out.args[0]).toMatch(/pnpm[\\/]bin[\\/]pnpm\.cjs$/);
  });
  it('spawns pnpm.exe directly for a standalone install with no pnpm.cmd', () => {
    const sep = process.platform === 'win32' ? ';' : ':';
    const env = { PATH: ['C:\\other', 'C:\\pnpm'].join(sep) };
    const exists = (p: string) => /pnpm\.exe$/.test(p);
    const out = pnpmSpawn(['x', 'a b'], { platform: 'win32', env, execPath: 'node.exe', exists });
    expect(out.command).toMatch(/pnpm\.exe$/);
    expect(out.command).not.toBe('node.exe');
    expect(out.args).toEqual(['x', 'a b']);
    expect(out.options).toEqual({});
  });
  it('ignores npm_execpath pointing at npx and uses the PATH lookup', () => {
    const env = { npm_execpath: 'C:\\node\\node_modules\\npm\\bin\\npx-cli.js', PATH: 'C:\\pnpm' };
    const out = pnpmSpawn(['x'], { platform: 'win32', env, execPath: 'node.exe', exists: p => /pnpm\.exe$/.test(p) });
    expect(out.command).toMatch(/pnpm\.exe$/);
  });
  it('uses the quoted shell fallback for a corepack-style pnpm.cmd with no pnpm.cjs beside it', () => {
    const env = { PATH: 'C:\\node' };
    const out = pnpmSpawn(['x', 'a b'], { platform: 'win32', env, execPath: 'node.exe', exists: p => /pnpm\.cmd$/.test(p) });
    expect(out).toEqual({ command: 'pnpm.cmd', args: ['x', '"a b"'], options: { shell: true } });
  });
  it.each(['100%', '%PATH%', 'a!b', 'a^b', 'say "hi"', 'x\ny', 'x\ry', 'x\0y'])('refuses %s in the cmd.exe fallback', arg => {
    expect(() => pnpmSpawn(['x', arg], { platform: 'win32', env: {}, exists: none })).toThrow(/Cannot start pnpm safely on Windows/);
  });
  it('still passes unsafe characters when pnpm is spawned without a shell', () => {
    const out = pnpmSpawn(['x', '100%'], { platform: 'win32', env: { PATH: 'C:\\pnpm' }, exists: p => /pnpm\.exe$/.test(p) });
    expect(out.args).toEqual(['x', '100%']);
  });
  it('falls back to a quoted shell command when no JS entry is found', () => {
    const out = pnpmSpawn(['test:e2e', '--', 'C:\\Program Files\\x y', 'a&b'], { platform: 'win32', env: {}, exists: none });
    expect(out.command).toBe('pnpm.cmd');
    expect(out.options).toEqual({ shell: true });
    expect(out.args).toEqual(['test:e2e', '--', '"C:\\Program Files\\x y"', '"a&b"']);
  });
});
describe('quoteCmdArg', () => {
  it('leaves safe values alone and quotes spaces, empties and trailing backslashes', () => {
    expect(quoteCmdArg('abc')).toBe('abc');
    expect(quoteCmdArg('')).toBe('""');
    expect(quoteCmdArg('a b')).toBe('"a b"');
    expect(quoteCmdArg('a b\\')).toBe('"a b\\\\"');
  });
});
describe('spawnFailureMessage', () => {
  it('is silent without an error and hints on ENOENT', () => {
    expect(spawnFailureMessage(undefined)).toBeUndefined();
    expect(spawnFailureMessage(Object.assign(Error('spawn pnpm ENOENT'), { code: 'ENOENT' }))).toContain('PATH');
    expect(spawnFailureMessage(Error('boom'))).toBe('Could not run pnpm: boom.');
  });
});
describe('spawnSignalMessage', () => {
  it('names the signal only when there is no status and no error', () => {
    expect(spawnSignalMessage({ status: null, signal: 'SIGTERM' })).toContain('SIGTERM');
    expect(spawnSignalMessage({ status: 1, signal: null })).toBeUndefined();
    expect(spawnSignalMessage({ status: null, signal: 'SIGTERM', error: Error('x') })).toBeUndefined();
  });
});
