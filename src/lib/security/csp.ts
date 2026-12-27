// Content Security Policy builder.
//
// In production Spectre loads everything from its own origin. The policy below
// reflects exactly what the app needs - nothing more. Any new external
// dependency MUST be added here with a justification comment, otherwise it
// will be blocked in production. Every browser test fails when the page breaks
// this policy (e2e/fixtures.ts).
//
// References:
//   - https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP
//   - https://nextjs.org/docs/app/building-your-application/configuring/content-security-policy

/**
 * Build a Content-Security-Policy header value.
 *
 * @param isDev `true` relaxes the policy for local development (HMR, eval,
 *   inline styles, the Vercel CLI inspector). Production builds use the
 *   strict policy regardless of `process.env.NODE_ENV`, so callers can also
 *   use this to preview the prod policy.
 *
 * Notes on each directive:
 *
 *   - default-src 'self': baseline; everything not explicitly allowed is
 *     blocked.
 *   - script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval':
 *     - 'unsafe-inline' is required by Next.js' inline hydration scripts.
 *       Nonces would replace it, but they need every page rendered per
 *       request, and Spectre's pages are static.
 *     - 'wasm-unsafe-eval' allows libghostty's same-origin WebAssembly
 *       module to compile without reopening broad JavaScript eval.
 *     - Vercel Analytics + Speed Insights load from paths that
 *       Vercel serves on our own origin (/_vercel/, or a random name). In
 *       development only, their debug builds load from
 *       https://va.vercel-scripts.com, so the `isDev` branch below allows it.
 *   - style-src 'self' 'unsafe-inline':
 *     - 'unsafe-inline' is required for the style attributes that React,
 *       shadcn/ui's Radix primitives and the terminal preview set.
 *   - img-src 'self' data:
 *     - `data:` is required for the background texture in globals.css.
 *     - Spectre loads no external images, so no remote host is allowed.
 *   - font-src 'self':
 *     - `next/font/google` self-hosts the fonts at build time, so Google
 *       Fonts domains are NOT required.
 *   - connect-src 'self':
 *     - The theme catalog, the WASM module and Vercel's analytics endpoints
 *       are all same-origin.
 *   - worker-src 'none': nothing starts a worker, the terminal included.
 *   - frame-ancestors 'none': disable embedding (anti-clickjacking).
 *     This is also reinforced by X-Frame-Options for older browsers.
 *   - base-uri 'self': prevent <base> tag injection which could
 *     re-anchor all relative URLs to an attacker-controlled origin.
 *   - form-action 'self': any future forms can only POST to our origin.
 *   - object-src 'none': no Flash, no <object>/<embed> content.
 *   - media-src 'none': the app has no audio/video.
 *   - manifest-src 'self': PWA manifest (if/when added) must be same-origin.
 *   - upgrade-insecure-requests: in prod, silently upgrade any stray
 *     http:// subresource to https://.
 */
export function buildCsp(isDev: boolean): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'"],
    "worker-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "object-src": ["'none'"],
    "media-src": ["'none'"],
    "manifest-src": ["'self'"],
  };

  if (isDev) {
    // Development needs:
    //   - 'unsafe-eval' for webpack/turbopack HMR
    //   - ws: / wss: for the HMR WebSocket
    //   - http: localhost and 127.0.0.1 (Next.js dev server)
    //   - va.vercel-scripts.com: Vercel Analytics and Speed Insights load their
    //     debug scripts from there in development. In production they load
    //     same-origin scripts, which 'self' already covers.
    directives["script-src"] = [
      ...directives["script-src"],
      "'unsafe-eval'",
      "https://va.vercel-scripts.com",
    ];
    directives["connect-src"] = [
      ...directives["connect-src"],
      "ws:",
      "wss:",
      "http://localhost:*",
      "http://127.0.0.1:*",
    ];
  } else {
    // Production: force any accidentally-included http:// subresource to
    // upgrade to https. Browsers ignore this directive over HTTP itself,
    // so it's harmless on localhost.
    directives["upgrade-insecure-requests"] = [];
  }

  return Object.entries(directives)
    .map(([key, values]) =>
      values.length === 0 ? key : `${key} ${values.join(" ")}`
    )
    .join("; ");
}

/**
 * Parse a CSP header value back into a structured form. Useful for tests
 * and for tooling that wants to assert the presence of a directive.
 */
export function parseCsp(header: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};

  for (const directive of header.split(";").map((d) => d.trim())) {
    if (!directive) continue;
    const [key, ...valueParts] = directive.split(/\s+/);
    result[key] = valueParts;
  }

  return result;
}
