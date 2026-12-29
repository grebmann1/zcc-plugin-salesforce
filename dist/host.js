// host.ts
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { isAbsolute, delimiter, join } from "node:path";
var row = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
function fields(value, keys) {
  const obj = row(value);
  return Object.fromEntries(keys.filter((key) => typeof obj[key] === "string" || typeof obj[key] === "boolean").map((key) => [key, obj[key]]));
}
var failure = (code, stderr) => ({ code, stderr, stdout: "" });
var active = 0;
function setup(host) {
  host.methods.register("salesforceSession", async (input, context) => {
    const args = command(row(input));
    if (!args || process.platform !== "darwin") throw new Error("Unsupported Salesforce session request.");
    if (active >= 4) throw new Error("Salesforce CLI busy. Try again shortly.");
    const env = {
      PATH: [join(homedir(), ".local/bin"), ...(process.env.PATH ?? "").split(delimiter).filter(isAbsolute)].join(delimiter),
      HOME: homedir(),
      SF_DISABLE_LOG_FILE: "true",
      SFDX_DISABLE_LOG_FILE: "true",
      SF_DISABLE_TELEMETRY: "true",
      SF_SKIP_NEW_VERSION_CHECK: "true"
    };
    for (const key of [
      "TMPDIR",
      "LANG",
      "NODE_EXTRA_CA_CERTS",
      "HTTPS_PROXY",
      "HTTP_PROXY",
      "NO_PROXY",
      "SF_USE_GENERIC_UNIX_KEYCHAIN",
      "SFDX_USE_GENERIC_UNIX_KEYCHAIN",
      "SF_CRYPTO_V2"
    ]) {
      if (process.env[key]) env[key] = process.env[key];
    }
    active++;
    try {
      return await new Promise((resolve) => {
        execFile("sf", args, {
          env,
          cwd: homedir(),
          shell: false,
          timeout: 28e3,
          killSignal: "SIGKILL",
          signal: context.signal,
          maxBuffer: OUTPUT_LIMIT,
          encoding: "utf8"
        }, (error, stdout) => {
          if (error?.code === "ENOENT") return resolve(failure(127, "Salesforce CLI (sf) was not found on PATH."));
          if (error?.killed || error?.name === "AbortError") return resolve(failure(1, "Salesforce CLI timed out or was cancelled."));
          if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return resolve(failure(1, "Salesforce CLI output exceeded the size limit."));
          try {
            const parsed = row(JSON.parse(stdout));
            if (!error && parsed.status === 0 && parsed.result != null) {
              const result = project(args, parsed.result);
              if (result != null) return resolve({ code: 0, stdout: JSON.stringify({ status: 0, result }), stderr: "" });
            }
          } catch {
          }
          resolve(failure(1, "Salesforce CLI could not complete the request. Check the target org and saved sign-in."));
        });
      });
    } finally {
      active--;
    }
  });
}
var OUTPUT_LIMIT = 2e6;
function command({ operation, alias }) {
  if (operation === "list") return ["org", "list", "--json"];
  if (typeof alias !== "string" || !/^[a-zA-Z0-9_][a-zA-Z0-9_.+@-]{0,254}$/.test(alias)) return null;
  if (operation === "display") return ["org", "display", "--json", "--target-org", alias];
  if (operation === "access") return ["org", "auth", "show-access-token", "--json", "--target-org", alias];
  return null;
}
var orgFields = [
  "alias",
  "username",
  "userName",
  "orgId",
  "id",
  "instanceUrl",
  "loginUrl",
  "apiVersion",
  "isSandbox",
  "isScratchOrg",
  "isScratch",
  "isDefaultUsername",
  "isDefaultDevHubUsername",
  "connectedStatus",
  "status"
];
function project(args, result) {
  if (args[1] === "list") {
    const rows = Array.isArray(result) ? result : Object.values(row(result)).filter(Array.isArray).flat();
    return rows.map((item) => fields(item, orgFields));
  }
  if (args[1] === "display") return fields(result, [...orgFields, "accessToken"]);
  return typeof result === "string" ? result : fields(result, ["accessToken"]);
}
export {
  setup as default
};
