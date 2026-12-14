import { expect, it } from 'vitest';
import { transform } from 'esbuild';
// @ts-expect-error The standalone Node fixture intentionally needs no compiler.
import { stagedAppSource } from './staged-app.mjs';

const root = 'C:\\play grounds\\plugin\\repo\\';
const host = 'D:\\hosts\\zana host';

it('generates an app fixture that parses, with Windows roots', async () => {
  const source: string = stagedAppSource(root, host);
  await expect(transform(source, { loader: 'ts', format: 'esm' })).resolves.toBeTruthy();
});

it('installs through the lock retry, once per folder', () => {
  const source: string = stagedAppSource('/r/', '/h');
  expect(source).toContain('installWithLockRetry(() => exec(');
  expect(source).toContain("'plugin', 'install', '.']");
  expect(source).toMatch(/packages.{1,4}cli.{1,4}dist.{1,4}bin.{1,4}zcc/);
});
