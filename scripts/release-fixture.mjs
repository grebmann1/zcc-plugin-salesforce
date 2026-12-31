import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Copy the compiled release inside the isolated profile for folder installation. */
export async function prepareReleaseFixture(home, source) {
  const folder = join(home, 'salesforce-release');
  await cp(source, folder, { recursive: true });
  const { zcc } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  // Studio's transport fixtures replace server.ts and reuse the source manifest.
  // Keep its real host entry. Compiled releases must supply their own dist files.
  if (zcc?.server === './server.ts' && zcc.host === './host.ts') {
    await cp(new URL('../host.ts', import.meta.url), join(folder, 'host.ts'));
  }
  return folder;
}

/** Windows reports these when another process (a scanner, an indexer, a dying child) briefly holds a file or directory. */
const TRANSIENT_LOCK = /being used by another process|EBUSY|EPERM|EACCES|ENOTEMPTY/i;

export function isTransientLock(error) {
  return TRANSIENT_LOCK.test([error?.message, error?.stderr, error?.stdout, error?.code].filter(Boolean).join('\n'));
}

/** Run one install attempt, retrying only a transient file lock; any other failure is thrown at once. */
export async function installWithLockRetry(run, { attempts = 3, delayMs = 2000, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await run(); }
    catch (error) {
      if (attempt >= attempts || !isTransientLock(error)) throw error;
      console.warn(`[e2e] plugin install hit a file lock (attempt ${attempt}/${attempts}); retrying`);
      await sleep(delayMs * attempt);
    }
  }
}
