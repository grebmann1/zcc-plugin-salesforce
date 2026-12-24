import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { execFile } from 'node:child_process';
import type { ZccPluginApi } from '@zana-ai/zcc-plugin-sdk/server';
import setup from '../host.js';
import { withSession } from '../lib/session.js';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));
const mock = vi.mocked(execFile);
const call = vi.fn();
const direct = vi.fn();
const primary = vi.fn();
const api = {
  sdk: { system: { defaultHost: primary } },
  host: { experimental_client: () => ({ call }) }
} as unknown as ZccPluginApi;
let handler: (input: unknown, context: { signal?: AbortSignal }) => Promise<unknown>;
function respond(result: unknown, error: unknown = null, raw = false) {
  mock.mockImplementationOnce(((file: string, args: string[], opts: unknown, done: Function) => {
    done(error, raw ? result : JSON.stringify({ status: 0, result }), 'private-error');
  }) as unknown as typeof execFile);
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'darwin' } }));
  primary.mockResolvedValue({ id: 'primary' });
  setup({ methods: { register(name, fn) { expect(name).toBe('salesforceSession'); handler = fn; } } });
  call.mockImplementation((_name, input) => handler(input, {}));
});
afterEach(() => vi.unstubAllGlobals());
const execute = withSession(api, direct, 'darwin');
it('uses the existing worker on other platforms', () => {
  expect(withSession(api, direct, 'linux')).toBe(direct);
  expect(withSession(api, direct, 'win32')).toBe(direct);
});
it('refuses unrecognized commands and non-mac hosts', async () => {
  await expect(handler({ operation: 'exec', command: 'test' }, {})).rejects.toThrow(/Unsupported/);
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'linux' } }));
  await expect(handler(request, {})).rejects.toThrow(/Unsupported/);
  expect(mock).not.toHaveBeenCalled();
});
it.each([
  [{ code: 'ENOENT' }, 'not found'], [{ killed: true }, 'timed out'], [{ code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }, 'size limit'],
  [null, 'could not complete'], [{ code: 1 }, 'could not complete']
])('reports bounded failures without echoing CLI output %j', async (error, message) => {
  respond('private-stdout', error, true);
  const result = await handler(request, {});
  expect(result).toMatchObject({ stderr: expect.stringContaining(message as string) });
  expect(JSON.stringify(result)).not.toContain('private-');
});
it('refuses offline or ambiguous routing and does not replay a failed call', async () => {
  primary.mockResolvedValueOnce(null);
  expect((await invoke()).code).toBe(1);
  expect(call).not.toHaveBeenCalled();
  call.mockRejectedValueOnce(Error('private-error'));
  const result = await invoke();
  expect(result.code).toBe(1);
  expect(JSON.stringify(result)).not.toContain('private-error');
  expect(call).toHaveBeenCalledTimes(1);
  expect(call).toHaveBeenCalledWith('salesforceSession', request, { hostId: 'primary', timeoutMs: 30000 });
  expect(direct).not.toHaveBeenCalled();
});
it('bounds concurrent CLI children, then releases slots', async () => {
  const callbacks: Function[] = [];
  mock.mockImplementation(((...args: Function[]) => callbacks.push(args.at(-1)!)) as unknown as typeof execFile);
  const active = Array.from({length: 4}, () => handler(request, {}));
  await expect(handler(request, {})).rejects.toThrow(/busy/);
  callbacks.forEach(cb => cb({ code: 1 }, '', ''));
  await Promise.all(active);
  respond({});
  await expect(handler(request, {})).resolves.toMatchObject({ code: 0 });
});
const request = { operation: 'list' };
const invoke = () => execute(['org','list','--json']);
it('limits the roster to public fields including large replies', async () => {
  respond({ nonScratchOrgs: [{ username: 'test', alias: 'dev', accessToken: 'private', refreshToken: 'private', padding: 'x'.repeat(32000) }] });
  const result = await invoke();
  expect(JSON.parse(result.stdout).result).toEqual([{ username: 'test', alias: 'dev' }]);
  expect(mock).toHaveBeenCalledWith('sf', ['org','list','--json'], expect.objectContaining({ shell: false, timeout: 28000 }), expect.any(Function));
});
it('supports display and the newer session command without exposing refresh credentials', async () => {
  respond({ username: 'test', instanceUrl: 'https://test', refreshToken: 'private' });
  const info = await execute(['org','display','--json','--target-org','dev']);
  expect(JSON.parse(info.stdout).result).toEqual({ username: 'test', instanceUrl: 'https://test' });
  respond({ accessToken: 'synthetic', refreshToken: 'private' });
  const token = await execute(['org','auth','show-access-token','--json','--target-org','dev']);
  expect(JSON.parse(token.stdout).result).toEqual({ accessToken: 'synthetic' });
  expect(mock.mock.calls[1][1]).toEqual(['org','auth','show-access-token','--json','--target-org','dev']);
  await expect(handler({ operation: 'display', alias: '--help' }, {})).rejects.toThrow();
  await expect(handler({ operation: 'deploy', alias: 'dev' }, {})).rejects.toThrow();
});
it('keeps project and other CLI commands in the worker', async () => {
  await execute(['org','list','--json'], { cwd: '/project' });
  await execute(['--version']);
  expect(direct).toHaveBeenCalledTimes(2);
  expect(call).not.toHaveBeenCalled();
});
