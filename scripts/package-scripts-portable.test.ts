import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// npm runs package.json scripts through cmd.exe on Windows. This guard fails when a script uses
// shell syntax that only works in a POSIX shell. Move such logic into a node script under scripts/.

const POSIX_COMMANDS = new Set(['rm', 'cp', 'mv', 'cat', 'ls', 'touch', 'chmod', 'ln', 'export', 'sed', 'grep', 'find', 'true', 'false']);

/** Returns one message per POSIX-only construct found in a package.json script. */
function findPosixOnlySyntax(script: string): string[] {
  const problems: string[] = [];
  let quote: '"' | "'" | null = null;
  let word = '';
  let hasWord = false;
  let words: string[] = [];
  const endWord = () => { if (hasWord) words.push(word); word = ''; hasWord = false; };
  const endCommand = () => {
    endWord();
    const [first, second] = words;
    if (first) {
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(first)) problems.push(`inline env assignment "${first}" (cmd.exe has no VAR=x cmd; use a node script)`);
      else if (POSIX_COMMANDS.has(first)) problems.push(`POSIX-only command "${first}"`);
      else if (first === 'mkdir' && second === '-p') problems.push('"mkdir -p" (cmd.exe treats -p as a directory name)');
      else if (/^\.\//.test(first)) problems.push(`"${first}" runs a file directly; cmd.exe cannot execute a ./ path (use node)`);
    }
    words = [];
  };
  for (let i = 0; i < script.length; i++) {
    const c = script[i];
    if (quote) {
      if (c === quote) quote = null; else word += c;
      continue;
    }
    if (c === '"' || c === "'") {
      if (c === "'") problems.push('single-quoted argument (cmd.exe passes the quotes through; use double quotes)');
      quote = c; hasWord = true; continue;
    }
    if (c === '&' || c === '|') {
      if (script[i + 1] === c) i++;
      endCommand(); continue;
    }
    if (c === ';') { problems.push('";" command separator (cmd.exe has no ;; use && or a node script)'); endCommand(); continue; }
    if (c === ' ' || c === '\t') { endWord(); continue; }
    if (c === '$' && /[A-Za-z_{(]/.test(script[i + 1] ?? '')) problems.push('"$" expansion outside quotes (cmd.exe uses %VAR%, and does not expand $VAR)');
    if (c === '`') problems.push('backtick command substitution');
    if (c === '*') problems.push('unquoted glob "*" (cmd.exe does not expand it; quote it for the tool or use a node script)');
    if (c === '{' && /^[^\s}]*,[^\s}]*\}/.test(script.slice(i + 1))) problems.push('unquoted brace expansion');
    word += c; hasWord = true;
    if (word.endsWith('/dev/null')) problems.push('"/dev/null" (cmd.exe uses NUL)');
  }
  endCommand();
  return problems;
}

function scriptsOf(path: string): Record<string, string> {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')).scripts ?? {};
}

describe('package.json scripts stay portable on Windows', () => {
  for (const file of ['../package.json', '../vendor/zcc-ui/package.json']) {
    const scripts = scriptsOf(file);
    it(`${file.replace('../', '')} has scripts and none use POSIX-only shell syntax`, () => {
      expect(Object.keys(scripts).length).toBeGreaterThan(0);
      const offenders = Object.entries(scripts).map(([name, body]) => ({ name, problems: findPosixOnlySyntax(body) })).filter((x) => x.problems.length);
      expect(offenders).toEqual([]);
    });
  }

  it('flags each POSIX-only construct', () => {
    const bad: Array<[string, RegExp]> = [
      ['NODE_ENV=production node build.js', /inline env assignment/],
      ['tsc && FOO=1 node x.js', /inline env assignment/],
      ['rm -rf dist', /"rm"/],
      ['npm run a && cp a b', /"cp"/],
      ['mkdir -p dist/x', /mkdir -p/],
      ['./bin/run.sh', /\.\//],
      ["node -e 'console.log(1)'", /single-quoted/],
      ['echo $HOME', /"\$" expansion/],
      ['echo ${HOME}', /"\$" expansion/],
      ['echo `date`', /backtick/],
      ['eslint src/*.ts', /glob/],
      ['cp a.{js,ts} dist', /brace expansion/],
      ['tsc; node x.js', /";"/],
      ['node x.js 2>/dev/null', /NUL/],
      ['husky || true', /"true"/],
    ];
    for (const [script, expected] of bad) expect(findPosixOnlySyntax(script).join('\n'), script).toMatch(expected);
  });

  it('accepts portable scripts, including POSIX characters that are only data', () => {
    const good = [
      'node --import tsx scripts/build-app.mjs',
      'tsc --noEmit -p tsconfig.json',
      'vitest run',
      'npm run build && npm run package',
      'npm run test:electron -- --grep "a|b"',
      'node -e "console.log(\'$HOME * a; b\')"',
      'node -e "const a = `${1}`; console.log(a)"',
      'eslint "src/**/*.ts"',
      'node scripts/x.mjs --out=dist --name=a=b',
      'node scripts/x.mjs || node scripts/y.mjs',
      'cross-env NODE_ENV=production node build.js',
      'mkdir dist',
    ];
    for (const script of good) expect(findPosixOnlySyntax(script), script).toEqual([]);
  });
});
