import { describe, expect, it } from 'vitest';
import {
  detect,
  detectBase64,
  detectCounter,
  detectJwt,
  detectSessionLike,
  detectUrlEncoded,
} from '../src/detectors.js';

const REAL_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('detectJwt', () => {
  it('detects a well-formed HS256 JWT and returns alg', () => {
    const d = detectJwt(REAL_JWT);
    expect(d?.alg).toBe('HS256');
    expect(d?.payload).toContain('John Doe');
  });

  it('returns null for something that merely has dots', () => {
    expect(detectJwt('a.b.c')).toBeNull();
  });

  it('returns null for a 2-segment token', () => {
    expect(detectJwt('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0')).toBeNull();
  });

  it('returns null when the header is not valid JSON', () => {
    expect(detectJwt('bm90anNvbg.cGF5.c2ln')).toBeNull();
  });
});

describe('detectBase64', () => {
  it('detects base64 with proper padding and mixed case', () => {
    const encoded = Buffer.from('hello world').toString('base64');
    expect(detectBase64(encoded)).toBe('hello world');
  });

  it('rejects short strings', () => {
    expect(detectBase64('ab12')).toBeNull();
  });

  it('rejects plain lowercase words that lack digits/mixed-case', () => {
    expect(detectBase64('password')).toBeNull();
  });

  it('rejects input with characters outside the base64 alphabet', () => {
    expect(detectBase64('!!!not base64!!!')).toBeNull();
  });

  it('rejects standard base64 with wrong length', () => {
    // length 9 → % 4 = 1, impossible
    expect(detectBase64('SGVsbG8xMg')).toBeNull();
  });

  it('decodes binary bytes as a hex preview', () => {
    const buf = Buffer.from([0x00, 0xff, 0x10, 0x20, 0x30, 0x40, 0x50, 0x60]);
    const encoded = buf.toString('base64');
    const out = detectBase64(encoded);
    expect(out).toMatch(/^[0-9a-f]+/);
  });
});

describe('detectUrlEncoded', () => {
  it('detects and decodes a %-encoded value', () => {
    expect(detectUrlEncoded('en%2DUS')).toBe('en-US');
  });

  it('returns null for values without any %XX', () => {
    expect(detectUrlEncoded('plain')).toBeNull();
  });

  it('returns null for invalid percent escapes', () => {
    expect(detectUrlEncoded('bad%ZZ')).toBeNull();
  });

  it('decodes UTF-8 multibyte escapes', () => {
    const raw = encodeURIComponent('日本語');
    expect(detectUrlEncoded(raw)).toBe('日本語');
  });
});

describe('detectSessionLike', () => {
  it('recognises a UUIDv4 string', () => {
    expect(detectSessionLike('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
  });

  it('recognises a 32-char hex session id', () => {
    expect(detectSessionLike('a'.repeat(32))).toBe(true);
  });

  it('rejects short hex strings', () => {
    expect(detectSessionLike('abcd1234')).toBe(false);
  });
});

describe('detectCounter', () => {
  it('matches a plain positive integer', () => {
    expect(detectCounter('12345')).toBe(true);
  });

  it('matches a negative integer', () => {
    expect(detectCounter('-42')).toBe(true);
  });

  it('rejects non-numeric values', () => {
    expect(detectCounter('abc')).toBe(false);
  });
});

describe('detect (top-level)', () => {
  it('labels empty strings as empty', () => {
    expect(detect('').hints).toEqual(['empty']);
  });

  it('prefers JWT over base64 when both match', () => {
    const d = detect(REAL_JWT);
    expect(d.hints).toEqual(['jwt']);
    expect(d.decoded).toContain('HS256');
  });

  it('labels a UUID as session-like', () => {
    const d = detect('550e8400-e29b-41d4-a716-446655440000');
    expect(d.hints).toEqual(['session-like']);
  });

  it('labels a plain alnum as plain', () => {
    expect(detect('darktheme').hints).toEqual(['plain']);
  });

  it('labels a counter correctly', () => {
    expect(detect('999').hints).toEqual(['counter']);
  });
});
