import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { isAbsolute, delimiter, join } from 'node:path';

// This entry runs on the primary machine. Only the operation below can choose
// argv. The worker supplies no executable, environment, cwd or host path.
type Host = { methods: { register(name: string, handler: (input: unknown, context: { signal?: AbortSignal }) => Promise<unknown>): void } };
type Row = Record<string, unknown>;
const row = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
function fields(value: unknown, keys: string[]) {
  const obj = row(value);
  return Object.fromEntries(keys.filter(key => typeof obj[key] === 'string' || typeof obj[key] === 'boolean').map(key => [key, obj[key]]));
}

const failure = (code: number, stderr: string) => ({ code, stderr, stdout: '' });
let active = 0;
export default function setup(host: Host) {
  host.methods.register('salesforceSession', async (input, context) => {
    const args = command(row(input));
    if (!args || process.platform !== 'darwin') throw new Error('Unsupported Salesforce session request.');
    if (active >= 4) throw new Error('Salesforce CLI busy. Try again shortly.');
    const env: NodeJS.ProcessEnv = {
      PATH: [join(homedir(), '.local/bin'), ...(process.env.PATH ?? '').split(delimiter).filter(isAbsolute)].join(delimiter),
      HOME: homedir(), SF_DISABLE_LOG_FILE: 'true', SFDX_DISABLE_LOG_FILE: 'true',
      SF_DISABLE_TELEMETRY: 'true', SF_SKIP_NEW_VERSION_CHECK: 'true'
    };
    for (const key of ['TMPDIR', 'LANG', 'NODE_EXTRA_CA_CERTS', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY',
      'SF_USE_GENERIC_UNIX_KEYCHAIN', 'SFDX_USE_GENERIC_UNIX_KEYCHAIN', 'SF_CRYPTO_V2']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    active++;
    try {
      return await new Promise(resolve => {
        execFile('sf', args, { env, cwd: homedir(), shell: false, timeout: 28000, killSignal: 'SIGKILL',
          signal: context.signal, maxBuffer: OUTPUT_LIMIT, encoding: 'utf8' }, (error, stdout) => {
          if (error?.code === 'ENOENT') return resolve(failure(127, 'Salesforce CLI (sf) was not found on PATH.'));
          if (error?.killed || error?.name === 'AbortError') return resolve(failure(1, 'Salesforce CLI timed out or was cancelled.'));
          if (error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return resolve(failure(1, 'Salesforce CLI output exceeded the size limit.'));
          // Never forward raw stdout on failure, stderr, stacks or auth files.
          try {
            const parsed = row(JSON.parse(stdout));
            if (!error && parsed.status === 0 && parsed.result != null) {
              const result = project(args, parsed.result);
              if (result != null) return resolve({ code: 0, stdout: JSON.stringify({ status: 0, result }), stderr: '' });
            }
          } catch { /* malformed, truncated or non-JSON reply */ }
          resolve(failure(1, 'Salesforce CLI could not complete the request. Check the target org and saved sign-in.'));
        });
      });
    } finally { active--; }
  });
}

const OUTPUT_LIMIT = 2_000_000;
function command({ operation, alias }: Row): string[] | null {
  if (operation === 'list') return ['org', 'list', '--json'];
  if (typeof alias !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_.+@-]{0,254}$/.test(alias)) return null;
  if (operation === 'display') return ['org', 'display', '--json', '--target-org', alias];
  if (operation === 'access') return ['org', 'auth', 'show-access-token', '--json', '--target-org', alias];
  return null;
}
const orgFields = ['alias', 'username', 'userName', 'orgId', 'id', 'instanceUrl', 'loginUrl', 'apiVersion',
  'isSandbox', 'isScratchOrg', 'isScratch', 'isDefaultUsername', 'isDefaultDevHubUsername', 'connectedStatus', 'status'];
function project(args: string[], result: unknown) {
  if (args[1] === 'list') {
    const rows = Array.isArray(result) ? result : Object.values(row(result)).filter(Array.isArray).flat();
    return rows.map(item => fields(item, orgFields));
  }
  // Legacy CLIs return the session token on display. New CLIs redact it
  // and ConnectionManager requests it separately for authenticated REST.
  if (args[1] === 'display') return fields(result, [...orgFields, 'accessToken']);
  return typeof result === 'string' ? result : fields(result, ['accessToken']);
}
