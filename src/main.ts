#!/usr/bin/env node
// CLI entry point. All IO is injectable so tests can drive the same code
// path a real `node dist/main.js <header>` would.

import { readFileSync } from 'node:fs';
import { parseCookieHeader } from './parser.js';
import { detect } from './detectors.js';
import {
  formatHuman,
  formatJson,
  formatTable,
  type FormattedCookie,
} from './formatters.js';

export interface RunIO {
  argv: string[];
  env: NodeJS.ProcessEnv;
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
  stdin?: NodeJS.ReadableStream;
  readFile?: (path: string) => string;
}

type Format = 'human' | 'json' | 'table';

interface ParsedArgs {
  header: string | null;
  fromStdin: boolean;
  filePath: string | null;
  format: Format;
  color: boolean | null; // null = auto
  decode: boolean;
  only: string[] | null;
  help: boolean;
  version: boolean;
}

const VERSION = '0.1.0';

const HELP = `cookie-decode ${VERSION} — decode a Cookie: header with zero deps.

Usage:
  cookie-decode "<cookie-header>"
  cookie-decode -                       read header from stdin
  cookie-decode --file <path>           read header from a file

Output:
  --format human|json|table   default: human (colorized)
  --no-color                  disable ANSI color (also: NO_COLOR=1)
  --no-decode                 skip auto-decoding of JWT/base64/url-encoded

Filtering:
  --only NAME1,NAME2          only show cookies with these names

Exit codes:
  0 success
  1 parse error
  2 bad command-line arguments

Hints emitted per cookie:
  [jwt]           three base64url segments with a valid header JSON
  [base64]        base64 or base64url payload, decoded in place
  [url-encoded]   contains %XX sequences, decoded in place
  [session-like]  UUID or hex-session string
  [counter]       plain integer
  [empty]         value is the empty string
  [plain]         nothing special

Note: this tool parses the *Cookie:* request header (client → server).
For the Set-Cookie response header (with attributes like SameSite, HttpOnly,
Path, Domain, Expires, Max-Age), use a dedicated parser.
`;

function parseArgs(
  argv: string[],
): { ok: true; args: ParsedArgs } | { ok: false; error: string } {
  const a: ParsedArgs = {
    header: null,
    fromStdin: false,
    filePath: null,
    format: 'human',
    color: null,
    decode: true,
    only: null,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      a.help = true;
    } else if (arg === '-V' || arg === '--version') {
      a.version = true;
    } else if (arg === '-') {
      a.fromStdin = true;
    } else if (arg === '--file') {
      const v = argv[++i];
      if (!v) return { ok: false, error: '--file requires a path' };
      a.filePath = v;
    } else if (arg === '--format') {
      const v = argv[++i];
      if (v !== 'human' && v !== 'json' && v !== 'table') {
        return { ok: false, error: `--format must be human|json|table, got: ${v}` };
      }
      a.format = v;
    } else if (arg === '--no-color') {
      a.color = false;
    } else if (arg === '--color') {
      a.color = true;
    } else if (arg === '--no-decode') {
      a.decode = false;
    } else if (arg === '--only') {
      const v = argv[++i];
      if (!v) return { ok: false, error: '--only requires NAME[,NAME...]' };
      a.only = v.split(',').map((s) => s.trim()).filter((s) => s !== '');
      if (a.only.length === 0) {
        return { ok: false, error: '--only requires at least one name' };
      }
    } else if (arg.startsWith('-')) {
      return { ok: false, error: `unknown flag: ${arg}` };
    } else {
      if (a.header !== null) {
        return {
          ok: false,
          error: 'multiple positional arguments; pass one cookie header string',
        };
      }
      a.header = arg;
    }
  }

  return { ok: true, args: a };
}

async function readStream(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function shouldColor(
  explicit: boolean | null,
  env: NodeJS.ProcessEnv,
  stdout: NodeJS.WritableStream,
): boolean {
  if (explicit !== null) return explicit;
  if (env.NO_COLOR) return false;
  // @ts-expect-error — isTTY is present on process.stdout at runtime
  if (typeof stdout.isTTY === 'boolean') return stdout.isTTY;
  return false;
}

export async function run(io: RunIO): Promise<number> {
  const parsed = parseArgs(io.argv);
  if (!parsed.ok) {
    io.stderr.write(`error: ${parsed.error}\n`);
    io.stderr.write(`run with --help for usage\n`);
    return 2;
  }
  const args = parsed.args;

  if (args.help) {
    io.stdout.write(HELP);
    return 0;
  }
  if (args.version) {
    io.stdout.write(`${VERSION}\n`);
    return 0;
  }

  let input: string;
  try {
    if (args.fromStdin) {
      if (!io.stdin) {
        io.stderr.write('error: stdin not available\n');
        return 2;
      }
      input = await readStream(io.stdin);
    } else if (args.filePath) {
      const reader = io.readFile ?? ((p: string) => readFileSync(p, 'utf8'));
      input = reader(args.filePath);
    } else if (args.header !== null) {
      input = args.header;
    } else {
      io.stderr.write('error: no cookie header provided\n');
      io.stderr.write('run with --help for usage\n');
      return 2;
    }
  } catch (err) {
    io.stderr.write(`error: ${(err as Error).message}\n`);
    return 1;
  }

  const result = parseCookieHeader(input);

  let cookies = result.cookies;
  if (args.only) {
    const set = new Set(args.only);
    cookies = cookies.filter((c) => set.has(c.name));
  }

  const items: FormattedCookie[] = cookies.map((cookie) => ({
    cookie,
    detection: args.decode
      ? detect(cookie.value)
      : { hints: cookie.value === '' ? ['empty'] : ['plain'], decoded: null },
  }));

  const color = shouldColor(args.color, io.env, io.stdout);
  const fmtOpts = { color, decode: args.decode };

  let out: string;
  if (args.format === 'json') {
    out = formatJson(items, fmtOpts);
  } else if (args.format === 'table') {
    out = formatTable(items, fmtOpts);
  } else {
    out = formatHuman(items, fmtOpts);
  }
  io.stdout.write(out);

  if (result.malformed.length > 0 && args.format === 'human') {
    io.stderr.write(
      `warning: ${result.malformed.length} malformed pair(s) skipped\n`,
    );
  }

  if (result.cookies.length === 0 && result.malformed.length > 0) {
    return 1;
  }
  return 0;
}

// Only run when executed directly (not when imported by tests).
const isMain =
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('/dist/main.js') ||
  process.argv[1]?.endsWith('\\dist\\main.js');

if (isMain) {
  run({
    argv: process.argv.slice(2),
    env: process.env,
    stdout: process.stdout,
    stderr: process.stderr,
    stdin: process.stdin,
  }).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`fatal: ${(err as Error).message}\n`);
      process.exitCode = 1;
    },
  );
}
