// Output formatters: human (colored), json, table (plain aligned).

import type { Cookie } from './parser.js';
import type { Detection, Hint } from './detectors.js';

export interface FormattedCookie {
  cookie: Cookie;
  detection: Detection;
}

export interface FormatOptions {
  color: boolean;
  decode: boolean;
}

const esc = '\x1b[';
const RESET = `${esc}0m`;
const DIM = `${esc}2m`;
const BOLD = `${esc}1m`;
const CYAN = `${esc}36m`;
const YELLOW = `${esc}33m`;
const GREEN = `${esc}32m`;
const MAGENTA = `${esc}35m`;
const BLUE = `${esc}34m`;

function paint(on: boolean, code: string, s: string): string {
  return on ? `${code}${s}${RESET}` : s;
}

const MAX_VALUE = 60;

function truncate(s: string, max = MAX_VALUE): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + '...';
}

/** Pick a color for each hint so the eye can sort them fast. */
function hintColor(h: Hint): string {
  switch (h) {
    case 'jwt':
      return MAGENTA;
    case 'base64':
      return BLUE;
    case 'url-encoded':
      return YELLOW;
    case 'session-like':
      return CYAN;
    case 'counter':
      return GREEN;
    case 'empty':
      return DIM;
    case 'plain':
      return DIM;
  }
}

function formatHints(hints: Hint[], color: boolean): string {
  return hints.map((h) => paint(color, hintColor(h), `[${h}]`)).join(' ');
}

export function formatHuman(
  items: FormattedCookie[],
  opts: FormatOptions,
): string {
  if (items.length === 0) {
    return paint(opts.color, DIM, '(no cookies)') + '\n';
  }
  const lines: string[] = [];
  const header = paint(
    opts.color,
    BOLD,
    `${items.length} cookie${items.length === 1 ? '' : 's'}`,
  );
  lines.push(header);
  lines.push('');

  for (const { cookie, detection } of items) {
    const name = paint(opts.color, BOLD + CYAN, cookie.name);
    const value = truncate(cookie.value);
    const size = paint(opts.color, DIM, `${cookie.size}B`);
    const hints = formatHints(detection.hints, opts.color);

    lines.push(`  ${name} = ${value}  ${size}  ${hints}`);
    if (opts.decode && detection.decoded) {
      const prefix = paint(opts.color, DIM, '    →');
      // Wrap long decoded lines so the output still fits in 100 cols.
      const decoded = detection.decoded;
      if (decoded.length <= 90) {
        lines.push(`${prefix} ${decoded}`);
      } else {
        const chunks: string[] = [];
        for (let i = 0; i < decoded.length; i += 90) {
          chunks.push(decoded.slice(i, i + 90));
        }
        for (const c of chunks) {
          lines.push(`${prefix} ${c}`);
        }
      }
    }
  }
  lines.push('');
  return lines.join('\n');
}

export function formatJson(
  items: FormattedCookie[],
  opts: FormatOptions,
): string {
  const out = items.map(({ cookie, detection }) => ({
    name: cookie.name,
    value: cookie.value,
    size: cookie.size,
    hints: detection.hints,
    decoded: opts.decode ? detection.decoded : null,
  }));
  return JSON.stringify(out, null, 2) + '\n';
}

export function formatTable(
  items: FormattedCookie[],
  opts: FormatOptions,
): string {
  if (items.length === 0) return '(no cookies)\n';

  const rows: string[][] = [['NAME', 'VALUE', 'SIZE', 'HINTS']];
  for (const { cookie, detection } of items) {
    rows.push([
      cookie.name,
      truncate(cookie.value, 40),
      `${cookie.size}B`,
      detection.hints.map((h) => `[${h}]`).join(' '),
    ]);
  }

  const widths = rows[0].map((_, col) =>
    Math.max(...rows.map((r) => r[col].length)),
  );

  const lines: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const line = r.map((cell, col) => cell.padEnd(widths[col])).join('  ');
    lines.push(line);
    if (i === 0) {
      lines.push(widths.map((w) => '-'.repeat(w)).join('  '));
    }
  }

  if (opts.decode) {
    for (const { cookie, detection } of items) {
      if (detection.decoded) {
        lines.push(`  ${cookie.name} → ${detection.decoded}`);
      }
    }
  }

  return lines.join('\n') + '\n';
}
