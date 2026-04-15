// base64url — RFC 7515 §2, Appendix C. Implemented from scratch to keep the
// runtime dependency count at zero. Used by the JWT detector to decode the
// header and payload segments of a `h.p.s` shaped value.

export function base64urlDecode(input: string): Buffer {
  if (!/^[A-Za-z0-9_-]*$/.test(input)) {
    throw new Error('invalid base64url: contains non-base64url characters');
  }
  const pad = input.length % 4;
  let padded: string;
  if (pad === 0) {
    padded = input;
  } else if (pad === 2) {
    padded = input + '==';
  } else if (pad === 3) {
    padded = input + '=';
  } else {
    throw new Error('invalid base64url: length mod 4 == 1');
  }
  const b64 = padded.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64');
}

export function base64urlDecodeToString(input: string): string {
  return base64urlDecode(input).toString('utf8');
}
