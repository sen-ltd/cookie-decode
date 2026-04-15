import { describe, expect, it } from 'vitest';
import {
  formatHuman,
  formatJson,
  formatTable,
  type FormattedCookie,
} from '../src/formatters.js';

const items: FormattedCookie[] = [
  {
    cookie: { name: 'session', value: 'abc123', size: 6 },
    detection: { hints: ['plain'], decoded: null },
  },
  {
    cookie: { name: 'lang', value: 'en%2DUS', size: 7 },
    detection: { hints: ['url-encoded'], decoded: 'en-US' },
  },
];

describe('formatJson', () => {
  it('emits valid JSON with all fields', () => {
    const out = formatJson(items, { color: false, decode: true });
    const parsed = JSON.parse(out);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      name: 'session',
      value: 'abc123',
      size: 6,
      hints: ['plain'],
      decoded: null,
    });
    expect(parsed[1].decoded).toBe('en-US');
  });

  it('omits decoded when decode=false', () => {
    const out = formatJson(items, { color: false, decode: false });
    const parsed = JSON.parse(out);
    expect(parsed[1].decoded).toBeNull();
  });
});

describe('formatTable', () => {
  it('renders a header row and aligned columns', () => {
    const out = formatTable(items, { color: false, decode: false });
    expect(out).toContain('NAME');
    expect(out).toContain('VALUE');
    expect(out).toContain('session');
    expect(out).toContain('[plain]');
    // The header separator should have dashes
    expect(out).toMatch(/---/);
  });

  it('shows decoded previews when decode=true', () => {
    const out = formatTable(items, { color: false, decode: true });
    expect(out).toContain('lang → en-US');
  });

  it('handles empty item list', () => {
    expect(formatTable([], { color: false, decode: true })).toContain('no cookies');
  });
});

describe('formatHuman', () => {
  it('contains cookie name and hint when color is off', () => {
    const out = formatHuman(items, { color: false, decode: true });
    expect(out).toContain('session');
    expect(out).toContain('[plain]');
    expect(out).toContain('[url-encoded]');
    expect(out).toContain('→ en-US');
  });

  it('uses ANSI escapes when color is on', () => {
    const out = formatHuman(items, { color: true, decode: true });
    expect(out).toContain('\x1b[');
  });

  it('reports cookie count in header', () => {
    const out = formatHuman(items, { color: false, decode: false });
    expect(out).toContain('2 cookies');
  });

  it('truncates very long values with ellipsis', () => {
    const longItem: FormattedCookie = {
      cookie: { name: 'big', value: 'x'.repeat(200), size: 200 },
      detection: { hints: ['plain'], decoded: null },
    };
    const out = formatHuman([longItem], { color: false, decode: true });
    expect(out).toContain('...');
  });
});
