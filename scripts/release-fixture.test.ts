import { expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error The standalone Node fixture intentionally needs no compiler.
import { prepareReleaseFixture } from './release-fixture.mjs';
it('copies the compiled runtime and assets into the isolated profile', async () => {
  const home = await mkdtemp(join(tmpdir(), 'salesforce-release-'));
  try {
    const source = join(home, 'source'); await mkdir(source);
    await writeFile(join(source, 'package.json'), '{"name":"@zcc-ext/salesforce"}');
    await mkdir(join(source, 'assets'));
    await writeFile(join(source, 'assets', 'app.js'), 'export default {};');
    const folder = await prepareReleaseFixture(home, source);
    expect(folder).toBe(join(home, 'salesforce-release'));
    expect(await readFile(join(folder, 'package.json'), 'utf8')).toContain('@zcc-ext/salesforce');
    expect(await readFile(join(folder, 'assets', 'app.js'), 'utf8')).toBe('export default {};');
  } finally { await rm(home, { recursive: true, force: true }); }
});

it('includes the real CLI host for Studio transport fixtures', async () => {
  const home = await mkdtemp(join(tmpdir(), 'salesforce-source-'));
  try {
    const source = join(home, 'source'); await mkdir(source);
    await writeFile(join(source, 'package.json'), JSON.stringify({ zcc: { server: './server.ts', host: './host.ts' } }));
    const folder = await prepareReleaseFixture(home, source);
    expect(await readFile(join(folder, 'host.ts'), 'utf8')).toBe(await readFile(new URL('../host.ts', import.meta.url), 'utf8'));
  } finally { await rm(home, { recursive: true, force: true }); }
});

// @ts-expect-error The standalone Node fixture intentionally needs no compiler.
import { installWithLockRetry, isTransientLock } from './release-fixture.mjs';
const lock = () => Object.assign(Error('Command failed: zcc plugin install .'), { stderr: 'error: Cannot read directory "../../..": The process cannot access the file because it is being used by another process.' });
const noWait = { sleep: async () => {}, delayMs: 0 };

it('recognises a Windows file lock but not an ordinary build failure', () => {
  expect(isTransientLock(lock())).toBe(true);
  expect(isTransientLock(Object.assign(Error('x'), { code: 'EBUSY' }))).toBe(true);
  expect(isTransientLock(Error('Could not resolve "./missing"'))).toBe(false);
  expect(isTransientLock(undefined)).toBe(false);
});

it('retries a transient lock and then succeeds', async () => {
  let calls = 0;
  const result = await installWithLockRetry(async () => { if (++calls < 3) throw lock(); return 'installed'; }, noWait);
  expect(result).toBe('installed');
  expect(calls).toBe(3);
});

it('gives up after the attempt limit and rethrows the last lock error', async () => {
  let calls = 0;
  await expect(installWithLockRetry(async () => { calls++; throw lock(); }, { ...noWait, attempts: 2 })).rejects.toThrow('Command failed');
  expect(calls).toBe(2);
});

it('does not retry a real failure', async () => {
  let calls = 0;
  await expect(installWithLockRetry(async () => { calls++; throw Error('Plugin preparation failed: syntax error'); }, noWait)).rejects.toThrow('syntax error');
  expect(calls).toBe(1);
});
