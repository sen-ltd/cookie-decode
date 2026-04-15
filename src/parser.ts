// Cookie header parser. RFC 6265 §4.2.1 describes the Cookie: header as
// `cookie-string = cookie-pair *( ";" SP cookie-pair )` where a cookie-pair
// is `cookie-name "=" cookie-value`. In practice the "SP" is optional, the
// value may be quoted with DQUOTE, and empty values happen. We accept all
// of these, including stray whitespace and trailing semicolons, because the
// point of this tool is to eat whatever you paste at it.
//
// Note: this is the *Cookie:* header (client → server), NOT *Set-Cookie:*.
// Set-Cookie has attributes (Path, Domain, Expires, HttpOnly, Secure,
// SameSite, Max-Age). People routinely confuse the two — see the README.

export interface Cookie {
  name: string;
  value: string;
  /** byte length of the raw (still-encoded) value */
  size: number;
}

export interface ParseResult {
  cookies: Cookie[];
  /** pairs we couldn't make sense of, preserved for reporting */
  malformed: string[];
}

/** Strip a single pair of surrounding DQUOTEs from a cookie value. */
function unquote(raw: string): string {
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    return raw.slice(1, -1);
  }
  return raw;
}

export function parseCookieHeader(header: string): ParseResult {
  const cookies: Cookie[] = [];
  const malformed: string[] = [];

  // Tolerate people copy-pasting the literal "Cookie: " prefix from devtools.
  let input = header.trim();
  if (/^cookie\s*:/i.test(input)) {
    input = input.replace(/^cookie\s*:\s*/i, '');
  }

  if (input === '') {
    return { cookies, malformed };
  }

  // Split on `;` then trim each pair. We intentionally don't split on
  // whitespace-only runs: a cookie value can legally contain spaces if
  // quoted, and the RFC requires the semicolon + optional space anyway.
  const parts = input.split(';');

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part === '') continue; // trailing semicolons, double semicolons

    const eq = part.indexOf('=');
    if (eq < 0) {
      // RFC 6265 actually requires `name=value`; a bare token isn't a
      // cookie-pair. We record it and keep going.
      malformed.push(part);
      continue;
    }

    const name = part.slice(0, eq).trim();
    if (name === '') {
      malformed.push(part);
      continue;
    }

    const rawValue = part.slice(eq + 1).trim();
    const value = unquote(rawValue);

    cookies.push({
      name,
      value,
      size: Buffer.byteLength(value, 'utf8'),
    });
  }

  return { cookies, malformed };
}
