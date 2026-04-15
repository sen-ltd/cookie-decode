import { describe, expect, it } from 'vitest';
import { Readable, Writable } from 'node:stream';
import { run, type RunIO } from '../src/main.js';

class Sink extends Writable {
  chunks: Buffer[] = [];
  _write(chunk: Buffer, _enc: string, cb: () => void): void {
    this.chunks.push(chunk);
    cb();
  }
  text(): string {
    return Buffer.concat(this.chunks).toString('utf8');
  }
}

function mkIo(
  argv: string[],
  opts: { stdin?: string; readFile?: (p: string) => string } = {},
): { io: RunIO; stdout: Sink; stderr: Sink } {
  const stdout = new Sink();
  const stderr = new Sink();
  const io: RunIO = {
    argv,
    env: { NO_COLOR: '1' },
    stdout,
    stderr,
    stdin:
      opts.stdin !== undefined ? Readable.from([Buffer.from(opts.stdin)]) : undefined,
    readFile: opts.readFile,
  };
  return { io, stdout, stderr };
}

describe('run()', () => {
  it('prints help with --help and exits 0', async () => {
    const { io, stdout } = mkIo(['--help']);
    const code = await run(io);
    expect(code).toBe(0);
    expect(stdout.text()).toContain('cookie-decode');
    expect(stdout.text()).toContain('Usage:');
  });

  it('prints version with --version', async () => {
    const { io, stdout } = mkIo(['--version']);
    expect(await run(io)).toBe(0);
    expect(stdout.text()).toMatch(/\d+\.\d+\.\d+/);
  });

  it('parses a positional cookie header in human format', async () => {
    const { io, stdout } = mkIo(['session=abc; theme=dark']);
    const code = await run(io);
    expect(code).toBe(0);
    const out = stdout.text();
    expect(out).toContain('session');
    expect(out).toContain('theme');
    expect(out).toContain('2 cookies');
  });

  it('outputs JSON with --format json', async () => {
    const { io, stdout } = mkIo(['--format', 'json', 'a=1; b=2']);
    expect(await run(io)).toBe(0);
    const parsed = JSON.parse(stdout.text());
    expect(parsed).toHaveLength(2);
    expect(parsed[0].name).toBe('a');
  });

  it('outputs a plain table with --format table', async () => {
    const { io, stdout } = mkIo(['--format', 'table', 'a=1; b=2']);
    expect(await run(io)).toBe(0);
    const out = stdout.text();
    expect(out).toContain('NAME');
    expect(out).toContain('a');
  });

  it('filters cookies with --only', async () => {
    const { io, stdout } = mkIo(['--format', 'json', '--only', 'b', 'a=1; b=2; c=3']);
    expect(await run(io)).toBe(0);
    const parsed = JSON.parse(stdout.text());
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe('b');
  });

  it('reads from stdin with "-"', async () => {
    const { io, stdout } = mkIo(['-', '--format', 'json'], {
      stdin: 'session=stdin_val',
    });
    expect(await run(io)).toBe(0);
    const parsed = JSON.parse(stdout.text());
    expect(parsed[0]).toMatchObject({ name: 'session', value: 'stdin_val' });
  });

  it('reads from --file', async () => {
    const { io, stdout } = mkIo(['--file', '/fake', '--format', 'json'], {
      readFile: () => 'fromfile=yes',
    });
    expect(await run(io)).toBe(0);
    const parsed = JSON.parse(stdout.text());
    expect(parsed[0].name).toBe('fromfile');
  });

  it('exit 2 on unknown flag', async () => {
    const { io, stderr } = mkIo(['--nope']);
    expect(await run(io)).toBe(2);
    expect(stderr.text()).toContain('unknown flag');
  });

  it('exit 2 on missing --file arg', async () => {
    const { io } = mkIo(['--file']);
    expect(await run(io)).toBe(2);
  });

  it('exit 2 when no header provided', async () => {
    const { io } = mkIo([]);
    expect(await run(io)).toBe(2);
  });

  it('--no-decode suppresses decoded previews', async () => {
    const { io, stdout } = mkIo(['--no-decode', '--format', 'json', 'lang=en%2DUS']);
    expect(await run(io)).toBe(0);
    const parsed = JSON.parse(stdout.text());
    expect(parsed[0].decoded).toBeNull();
  });

  it('detects a JWT-looking cookie and exposes alg', async () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const { io, stdout } = mkIo(['--format', 'json', `token=${jwt}`]);
    expect(await run(io)).toBe(0);
    const parsed = JSON.parse(stdout.text());
    expect(parsed[0].hints).toEqual(['jwt']);
    expect(parsed[0].decoded).toContain('HS256');
  });

  it('reports malformed pairs on stderr in human mode', async () => {
    const { io, stderr } = mkIo(['a=1; bareword; b=2']);
    expect(await run(io)).toBe(0);
    expect(stderr.text()).toContain('malformed');
  });
});
