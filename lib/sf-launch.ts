import { realpathSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';

/**
 * An npm install of sf starts with an env shebang. Run its official JS entry
 * with the worker's Node runtime so the sandbox needs no general shell or env
 * grant. Native installations and Windows keep their normal launch path.
 */
export function sfLaunch(args: string[], path = process.env.PATH ?? '', platform = process.platform,
  resolve: (file: string) => string = realpathSync) {
  if (platform !== 'win32') {
    for (const dir of path.split(delimiter).filter(isAbsolute).slice(0, 256)) {
      try {
        const file = resolve(join(dir, 'sf'));
        if (file.endsWith('/@salesforce/cli/bin/run.js')) {
          return { command: process.execPath, args: [file, ...args] };
        }
        break;
      } catch { /* Keep searching PATH for an installed client. */ }
    }
  }
  return { command: 'sf', args };
}

/** A blocked native credential helper is different from a missing CLI or expired session. */
export function sfKeychainError({ stdout, stderr }: { stdout: string; stderr: string }): string | undefined {
  const failure = stderr + '\n' + stdout;
  if (/\b(?:EPERM|EACCES)\b|operation not permitted|permission denied/i.test(failure)
      && /keyChainImpl\.js|KeychainAccess\.getPassword|spawn (?:\/usr\/bin\/)?security\b/i.test(failure)) {
    return 'Salesforce CLI could not access macOS Keychain. Check plugin permissions before signing in again.';
  }
}
