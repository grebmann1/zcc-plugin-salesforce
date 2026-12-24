import { describe, it, expect, vi } from 'vitest';
import { sfLaunch } from '../lib/sf-launch.js';

describe('sf launcher', () => {
  const argv = ['org', 'display', '--target-org', 'a b'];
  const script = '/opt/example path/node_modules/@salesforce/cli/bin/run.js';
  it('uses the installed JS entry without passing through a shell', () => {
    const resolve = vi.fn().mockImplementationOnce(() => { throw new Error('missing'); }).mockReturnValue(script);
    expect(sfLaunch(argv, ':/missing:relative:/opt/bin', 'darwin', resolve)).toEqual({ command: process.execPath, args: [script, ...argv] });
    expect(resolve.mock.calls).toEqual([['/missing/sf'], ['/opt/bin/sf']]);
  });
  it('leaves native launchers, unavailable clients and Windows alone', () => {
    const resolve = vi.fn().mockReturnValue('/opt/bin/sf');
    expect(sfLaunch(argv, '/opt/bin:/other', 'linux', resolve)).toEqual({ command: 'sf', args: argv });
    expect(sfLaunch(argv, '', 'darwin', resolve).command).toBe('sf');
    expect(sfLaunch(argv, '/bin', 'win32', resolve).command).toBe('sf');
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});
