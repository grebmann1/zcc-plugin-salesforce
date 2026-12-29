import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { listActionMethods, searchCodeMode } from 'sf-agentic-tools';
import requests from './fixtures/code-search-100.json';
import manifest from '../vendor/release-manifest.json';
import pkg from '../package.json';

it('pins the same SDK archive, integrity and catalog throughout the build', () => {
  const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url));
  const archive = 'sf-agentic-tools-' + manifest.version + '.tgz';
  const file = 'file:vendor/' + archive;
  const lock = JSON.parse(read('package-lock.json').toString());
  expect(manifest.tag).toBe('v' + manifest.version);
  expect(pkg.dependencies['sf-agentic-tools']).toBe(file);
  expect(lock.packages[''].dependencies['sf-agentic-tools']).toBe(file);
  expect(lock.packages['node_modules/sf-agentic-tools']).toMatchObject({
    resolved: file, version: manifest.version, integrity: manifest.npmIntegrity
  });
  expect('sha512-' + createHash('sha512').update(read('vendor/' + archive)).digest('base64')).toBe(manifest.npmIntegrity);
  const files = [archive, 'catalog.json', 'release-manifest.json'];
  expect(read('vendor/SHA256SUMS').toString().trim().split('\n')).toEqual(
    files.map(name => createHash('sha256').update(read('vendor/' + name)).digest('hex') + '  ' + name)
  );
});

it('tracks search quality on the frozen 100-request corpus without dispatching any tool', async () => {
  const paths = new Map<string, string>(listActionMethods().map(item => [item.path, item.tool]));
  expect(new Set(requests.map(row => row.query)).size).toBe(100);
  expect(new Set(requests.map(row => paths.get(row.expected))).size).toBe(21);
  let first = 0, five = 0, empty = 0, unexpectedEffects = 0;
  for (const item of requests) {
    for (const path of [item.expected, ...item.alternates]) expect(paths.has(path), path).toBe(true);
    const { matches } = await searchCodeMode({ query: item.query, limit: 5 });
    const results = matches.map(match => match.method.slice(3));
    if (!matches.length) empty++;
    if (results[0] === item.expected) first++;
    if (results.includes(item.expected)) five++;
    if (item.intent === 'read' && matches[0]?.permissions.effects &&
        ![item.expected, ...item.alternates].includes(results[0])) unexpectedEffects++;
  }
  // Baseline from the first blind run. Replays measure regressions, not generalization.
  expect(first).toBeGreaterThanOrEqual(54);
  expect(five).toBeGreaterThanOrEqual(75);
  expect(empty).toBeLessThanOrEqual(7);
  expect(unexpectedEffects).toBeLessThanOrEqual(2);
});
