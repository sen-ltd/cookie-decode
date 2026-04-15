import { describe, expect, it } from 'vitest';
import { parseCookieHeader } from '../src/parser.js';

describe('parseCookieHeader', () => {
  it('parses a single simple cookie', () => {
    const r = parseCookieHeader('session=abc123');
    expect(r.cookies).toEqual([{ name: 'session', value: 'abc123', size: 6 }]);
    expect(r.malformed).toEqual([]);
  });

  it('parses multiple cookies with RFC-standard separator', () => {
    const r = parseCookieHeader('a=1; b=2; c=3');
    expect(r.cookies.map((c) => c.name)).toEqual(['a', 'b', 'c']);
    expect(r.cookies.map((c) => c.value)).toEqual(['1', '2', '3']);
  });

  it('tolerates missing spaces after semicolons', () => {
    const r = parseCookieHeader('a=1;b=2;c=3');
    expect(r.cookies).toHaveLength(3);
  });

  it('tolerates extra whitespace around names and values', () => {
    const r = parseCookieHeader('  foo  =  bar  ;  baz=qux  ');
    expect(r.cookies).toEqual([
      { name: 'foo', value: 'bar', size: 3 },
      { name: 'baz', value: 'qux', size: 3 },
    ]);
  });

  it('strips surrounding DQUOTE from quoted values', () => {
    const r = parseCookieHeader('session="hello world"');
    expect(r.cookies[0].value).toBe('hello world');
  });

  it('does not strip non-paired quotes', () => {
    const r = parseCookieHeader('session="hello');
    expect(r.cookies[0].value).toBe('"hello');
  });

  it('handles empty values', () => {
    const r = parseCookieHeader('empty=; next=1');
    expect(r.cookies[0]).toEqual({ name: 'empty', value: '', size: 0 });
    expect(r.cookies[1].name).toBe('next');
  });

  it('skips trailing and doubled semicolons', () => {
    const r = parseCookieHeader('a=1;;b=2;;;');
    expect(r.cookies).toHaveLength(2);
  });

  it('records bare tokens without "=" as malformed', () => {
    const r = parseCookieHeader('a=1; lonely; b=2');
    expect(r.cookies.map((c) => c.name)).toEqual(['a', 'b']);
    expect(r.malformed).toEqual(['lonely']);
  });

  it('records "=value" (empty name) as malformed', () => {
    const r = parseCookieHeader('=orphan');
    expect(r.cookies).toEqual([]);
    expect(r.malformed).toEqual(['=orphan']);
  });

  it('strips a leading "Cookie:" prefix copied from devtools', () => {
    const r = parseCookieHeader('Cookie: session=abc; theme=dark');
    expect(r.cookies.map((c) => c.name)).toEqual(['session', 'theme']);
  });

  it('strips a leading "cookie:" prefix case-insensitively', () => {
    const r = parseCookieHeader('cookie:a=1');
    expect(r.cookies[0].name).toBe('a');
  });

  it('returns empty result for empty input', () => {
    expect(parseCookieHeader('').cookies).toEqual([]);
    expect(parseCookieHeader('   ').cookies).toEqual([]);
  });

  it('reports byte size for multibyte values', () => {
    const r = parseCookieHeader('lang=日本');
    expect(r.cookies[0].value).toBe('日本');
    expect(r.cookies[0].size).toBe(6); // 2 kanji × 3 bytes in UTF-8
  });

  it('allows "=" inside the value (first "=" is the split)', () => {
    const r = parseCookieHeader('token=a=b=c');
    expect(r.cookies[0]).toEqual({ name: 'token', value: 'a=b=c', size: 5 });
  });
});
