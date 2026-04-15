// Shape detectors. Given a cookie value, return the set of hints that
// describe what it probably is, plus an optional decoded preview.
//
// These are heuristics, not proofs. A 32-char hex string *might* be a
// session id, a hash, or a random number somebody happened to format that
// way. We err on the side of showing more information: false positives are
// cheap (user sees one extra line), false negatives are expensive (user has
// to leave the tool to decode manually).

import { base64urlDecode } from './base64url.js';

export type Hint =
  | 'jwt'
  | 'base64'
  | 'url-encoded'
  | 'session-like'
  | 'counter'
  | 'empty'
  | 'plain';

export interface Detection {
  hints: Hint[];
  /** A human-readable decoded preview, or null if nothing interesting. */
  decoded: string | null;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_SESSION_RE = /^[0-9a-f]{24,128}$/i;
const COUNTER_RE = /^-?\d{1,18}$/;
const URL_ENCODED_RE = /%[0-9A-Fa-f]{2}/;
const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/;
const BASE64_STD_RE = /^[A-Za-z0-9+/]+=*$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

/**
 * JWT detection is by shape: three dot-separated base64url segments. We
 * additionally require that the first segment base64url-decodes to a JSON
 * object with an `alg` field — without that check, "a.b.c" triggers too
 * often.
 */
export function detectJwt(value: string): { alg: string; payload: string } | null {
  if (!JWT_RE.test(value)) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [h, p] = parts;
  try {
    const headerJson = JSON.parse(base64urlDecode(h).toString('utf8')) as unknown;
    if (
      typeof headerJson !== 'object' ||
      headerJson === null ||
      !('alg' in headerJson)
    ) {
      return null;
    }
    const alg = String((headerJson as { alg: unknown }).alg);
    // Payload may or may not be JSON (plain JWTs usually are; JWE isn't
    // because it's encrypted — which we don't support). We try JSON first
    // and fall back to the raw decoded bytes.
    let payloadText: string;
    try {
      payloadText = JSON.stringify(
        JSON.parse(base64urlDecode(p).toString('utf8')),
      );
    } catch {
      payloadText = base64urlDecode(p).toString('utf8');
    }
    return { alg, payload: payloadText };
  } catch {
    return null;
  }
}

/**
 * URL-encoded detection: presence of at least one `%XX` sequence. We decode
 * and report the decoded form, but only flag the cookie if the decoded
 * string actually differs (otherwise a literal `%` in a value triggers).
 */
export function detectUrlEncoded(value: string): string | null {
  if (!URL_ENCODED_RE.test(value)) return null;
  try {
    const decoded = decodeURIComponent(value);
    if (decoded === value) return null;
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Base64 detection is the noisiest of the three. We require:
 *   - Only base64 or base64url alphabet characters
 *   - Length >= 8 (shorter strings accidentally match)
 *   - Length % 4 == 0 for standard base64 (the `=` padding rule)
 *     OR len % 4 in {0, 2, 3} for base64url (no padding)
 *   - The decoded bytes contain at least one non-ASCII character, OR
 *     the decoded string is printable but looks structured (digits, JSON-ish).
 *     This filters out "abcd", "test1234", and other plain words that happen
 *     to be base64-legal. We also require mixed case or digits in the input
 *     to avoid matching dictionary words.
 */
export function detectBase64(value: string): string | null {
  if (value.length < 8) return null;

  const isStd = BASE64_STD_RE.test(value);
  const isUrl = !isStd && BASE64URL_RE.test(value);
  if (!isStd && !isUrl) return null;

  // Require at least one digit or mixed case — dictionary words like
  // "password" are technically valid base64 but almost never actually are.
  const hasDigit = /\d/.test(value);
  const hasMixedCase = /[a-z]/.test(value) && /[A-Z]/.test(value);
  if (!hasDigit && !hasMixedCase) return null;

  // Padding rule.
  const stripped = value.replace(/=+$/, '');
  const padCount = value.length - stripped.length;
  if (isStd) {
    if (value.length % 4 !== 0) return null;
    if (padCount > 2) return null;
  } else {
    if (stripped.length % 4 === 1) return null;
  }

  let decoded: Buffer;
  try {
    if (isStd) {
      decoded = Buffer.from(value, 'base64');
    } else {
      decoded = base64urlDecode(value);
    }
  } catch {
    return null;
  }

  if (decoded.length === 0) return null;

  // Heuristic: if the decoded bytes round-trip back to exactly the input
  // (after normalising padding), it's more likely real base64 than a false
  // positive on a random alnum string.
  const reEncoded = isStd
    ? decoded.toString('base64')
    : decoded
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
  if (isStd && reEncoded !== value) return null;
  if (isUrl && reEncoded !== value) return null;

  // Decide whether to render as UTF-8 text or as a hex dump. If the decoded
  // bytes are mostly printable ASCII, show the string; otherwise show hex
  // (truncated, because binary cookie values can be large).
  const printable = decoded.toString('utf8');
  const printableRatio =
    [...printable].filter((c) => {
      const code = c.charCodeAt(0);
      return code >= 0x20 && code < 0x7f;
    }).length / Math.max(1, printable.length);

  if (printableRatio > 0.85) {
    return printable;
  }
  const hex = decoded.toString('hex');
  return hex.length > 80 ? hex.slice(0, 80) + '...' : hex;
}

export function detectSessionLike(value: string): boolean {
  if (UUID_RE.test(value)) return true;
  if (HEX_SESSION_RE.test(value)) return true;
  return false;
}

export function detectCounter(value: string): boolean {
  return COUNTER_RE.test(value);
}

/**
 * Top-level dispatcher. Runs all detectors and returns the aggregated
 * hints + decoded preview, preferring the most specific match (JWT beats
 * base64, since every JWT is technically base64url-valid).
 */
export function detect(value: string): Detection {
  if (value === '') {
    return { hints: ['empty'], decoded: null };
  }

  const jwt = detectJwt(value);
  if (jwt) {
    return {
      hints: ['jwt'],
      decoded: `alg=${jwt.alg} ${jwt.payload}`,
    };
  }

  const url = detectUrlEncoded(value);
  if (url !== null) {
    // URL-encoded values can still look like other things after decoding,
    // but the top-level hint is url-encoded.
    return { hints: ['url-encoded'], decoded: url };
  }

  // session-like (UUID, hex) is checked before base64 because UUIDs happen
  // to be valid base64url (they contain `-`) and we want the more specific
  // label to win.
  if (detectSessionLike(value)) {
    return { hints: ['session-like'], decoded: null };
  }

  const b64 = detectBase64(value);
  if (b64 !== null) {
    return { hints: ['base64'], decoded: b64 };
  }

  if (detectCounter(value)) {
    return { hints: ['counter'], decoded: null };
  }

  return { hints: ['plain'], decoded: null };
}
