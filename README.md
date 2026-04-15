# cookie-decode

A zero-dependency TypeScript CLI that takes a raw `Cookie:` header — the kind
you copy out of devtools, `curl -v`, or an nginx access log — and prints every
cookie in a readable table, auto-decoding JWTs, base64, and URL-encoded values
in place.

Built for the moment in a debugging session where you have a header like this
in front of you:

```
session=abc123; theme=dark; token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIi...; lang=en%2DUS
```

…and you want to know, right now, what each of those cookies actually is
without pasting them into four different web tools.

## Why

Debugging auth flows means staring at cookie jars. Cookies in the wild are a
mess: some are opaque session ids, some are JWTs, some are base64-encoded
protobufs, some are URL-encoded locale strings, and some are the literal
number `1`. `cookie-decode` parses the header, and for each cookie it:

- Shows the name, value, and size
- Attaches a hint — `[jwt]`, `[base64]`, `[url-encoded]`, `[session-like]`,
  `[counter]`, `[empty]`, or `[plain]`
- When something looks decodable, decodes it inline (JWT header + payload,
  base64 text or hex, URL-decoded string)

Zero runtime dependencies. The JWT decoder uses Node's built-in `Buffer` with
a hand-written base64url step (RFC 7515 Appendix C). The header parser is
about 60 lines of string splitting — RFC 6265 §4.2 turns out to be simpler
than `tough-cookie` suggests.

## Install

```bash
git clone https://github.com/sen-ltd/cookie-decode
cd cookie-decode
npm install
npm run build
node dist/main.js "session=abc; theme=dark"
```

Or run it in Docker:

```bash
docker build -t cookie-decode .
docker run --rm cookie-decode "session=abc123; theme=dark"
```

## Usage

```
cookie-decode "<cookie-header>"        # positional argument
cookie-decode -                        # read from stdin
cookie-decode --file path/to/headers   # read from file

Flags:
  --format human|json|table   default: human
  --only NAME1,NAME2          show only these cookies
  --no-decode                 skip JWT/base64/url-encoded decoding
  --no-color                  plain ANSI-free output (also NO_COLOR=1)
```

### Examples

Decode a real cookie header from `curl -v`:

```bash
curl -v https://example.com 2>&1 | grep -i 'cookie:' | cookie-decode -
```

Inspect one cookie out of many:

```bash
cookie-decode "a=1; b=2; c=3" --only b
```

Pipe into `jq`:

```bash
cookie-decode "session=abc; token=eyJhbGci.eyJzdWIi.sig" --format json | jq '.[] | select(.hints[0]=="jwt")'
```

## Exit codes

| Code | Meaning |
|------|---------|
| 0    | success |
| 1    | parse error — nothing usable in the input |
| 2    | bad command-line arguments |

## What this is *not*

- **Not a `Set-Cookie:` parser.** `Set-Cookie` is the *response* header, with
  attributes like `Path`, `Domain`, `Expires`, `Max-Age`, `HttpOnly`,
  `Secure`, and `SameSite`. This tool parses the `Cookie:` *request* header,
  which has none of those — it's just `name=value; name=value`. Confusing the
  two is the single most common mistake when people first read RFC 6265.
- **Not a JWT verifier.** We decode JWT headers and payloads so you can read
  them, but we never check signatures. For verification see
  [jwt-inspect](https://github.com/sen-ltd/jwt-inspect).
- **Not an encrypted-cookie decoder.** If your framework seals cookies
  (Rails, Django signed cookies, express-session with a secret), the base64
  you see here is the ciphertext.

## Development

```bash
npm install
npm test        # vitest, 40+ cases
npm run build
```

Strict TypeScript (`strict`, `noUnusedLocals`, `noUnusedParameters`). No
runtime dependencies; `tsx`, `typescript`, `vitest`, and `@types/node` are
dev-only.

## License

MIT. See [LICENSE](LICENSE).

<!-- sen-publish:links -->
## Links

- 📝 dev.to: https://dev.to/sendotltd/http-cookies-in-the-wild-are-a-mess-i-built-a-cli-that-eats-them-30cc
<!-- /sen-publish:links -->
