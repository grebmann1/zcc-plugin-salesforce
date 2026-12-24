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
