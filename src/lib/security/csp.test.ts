import { describe, it, expect } from "vitest";
import { buildCsp, parseCsp } from "@/lib/security/csp";

describe("buildCsp", () => {
  it("includes the baseline directives in production mode", () => {
    const csp = buildCsp(false);
    const parsed = parseCsp(csp);

    expect(parsed["default-src"]).toEqual(["'self'"]);
    expect(parsed["frame-ancestors"]).toEqual(["'none'"]);
    expect(parsed["base-uri"]).toEqual(["'self'"]);
    expect(parsed["form-action"]).toEqual(["'self'"]);
    expect(parsed["object-src"]).toEqual(["'none'"]);
    expect(parsed["media-src"]).toEqual(["'none'"]);
    expect(parsed["manifest-src"]).toEqual(["'self'"]);
  });

  it("allows nothing but our own origin in production", () => {
    const parsed = parseCsp(buildCsp(false));

    expect(parsed["script-src"]).toEqual(["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"]);
    expect(parsed["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(parsed["img-src"]).toEqual(["'self'", "data:"]);
    expect(parsed["font-src"]).toEqual(["'self'"]);
    expect(parsed["connect-src"]).toEqual(["'self'"]);
    expect(parsed["worker-src"]).toEqual(["'none'"]);
    // Whatever directive is added later: no other host, and no blob: URLs.
    expect(buildCsp(false)).not.toMatch(/https?:|wss?:|blob:|\*/);
  });

  it("sets upgrade-insecure-requests in production", () => {
    const parsed = parseCsp(buildCsp(false));
    expect(parsed["upgrade-insecure-requests"]).toBeDefined();
  });

  it("does not include upgrade-insecure-requests in development", () => {
    const parsed = parseCsp(buildCsp(true));
    expect(parsed["upgrade-insecure-requests"]).toBeUndefined();
  });

  it("allows HMR primitives only in development", () => {
    const prod = parseCsp(buildCsp(false));
    const dev = parseCsp(buildCsp(true));

    expect(prod["script-src"]).not.toContain("'unsafe-eval'");
    expect(dev["script-src"]).toContain("'unsafe-eval'");

    expect(prod["connect-src"]).not.toContain("ws:");
    expect(dev["connect-src"]).toContain("ws:");
    expect(dev["connect-src"]).toContain("wss:");

    expect(prod["connect-src"]).not.toContain("http://localhost:*");
    expect(dev["connect-src"]).toContain("http://localhost:*");
  });

  it("allows Vercel's debug scripts only in development", () => {
    const dev = parseCsp(buildCsp(true));

    expect(dev["script-src"]).toContain("https://va.vercel-scripts.com");
    expect(buildCsp(false)).not.toMatch(/vercel-scripts/);
  });

  it("allows WASM compilation without reopening broad JavaScript eval in production", () => {
    const parsed = parseCsp(buildCsp(false));
    expect(parsed["script-src"]).toContain("'wasm-unsafe-eval'");
    expect(parsed["script-src"]).not.toContain("'unsafe-eval'");
  });
});

describe("parseCsp", () => {
  it("round-trips a real CSP value", () => {
    const csp = "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; object-src 'none'";
    const parsed = parseCsp(csp);
    expect(parsed["default-src"]).toEqual(["'self'"]);
    expect(parsed["script-src"]).toEqual(["'self'", "'unsafe-inline'", "blob:"]);
    expect(parsed["object-src"]).toEqual(["'none'"]);
  });

  it("ignores empty directive segments", () => {
    const parsed = parseCsp("default-src 'self';;; object-src 'none'");
    expect(parsed["default-src"]).toEqual(["'self'"]);
    expect(parsed["object-src"]).toEqual(["'none'"]);
  });
});
