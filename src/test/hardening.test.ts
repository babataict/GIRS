import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders, withSecurityHeaders } from "@/lib/security-headers";
import { allowedOrigins, corsHeaders } from "../../supabase/functions/_shared/cors.ts";

const supabaseUrl = "https://abc.supabase.co";

describe("security headers and CSP [Phase 11]", () => {
  it("allows only the app and the Supabase project as API origins", () => {
    const csp = contentSecurityPolicy({ supabaseUrl, https: true });
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/connect-src[^;]*\bws:/);
  });

  it("relaxes only what the dev server needs, and survives a bad URL", () => {
    expect(contentSecurityPolicy({ supabaseUrl, https: false, dev: true })).toMatch(/'unsafe-eval'.*ws: wss:/s);
    expect(contentSecurityPolicy({ supabaseUrl: "not a url", https: false })).toContain("connect-src 'self';");
  });

  it("sends HSTS only over HTTPS", () => {
    expect(securityHeaders({ supabaseUrl, https: true })["strict-transport-security"]).toContain("max-age=63072000");
    expect(securityHeaders({ supabaseUrl, https: false })["strict-transport-security"]).toBeUndefined();
  });

  it("adds headers without overwriting ones a route set itself", async () => {
    const r = withSecurityHeaders(new Response("ok", { status: 201, headers: { "referrer-policy": "no-referrer" } }), { supabaseUrl, https: true });
    expect(r.status).toBe(201);
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await r.text()).toBe("ok");
  });
});

describe("Edge Function CORS allow-list", () => {
  it("echoes only allowed origins", () => {
    const allowed = allowedOrigins("http://localhost:8080, https://etax.example");
    expect(corsHeaders("https://etax.example", allowed)["access-control-allow-origin"]).toBe("https://etax.example");
    expect(corsHeaders("https://evil.example", allowed)["access-control-allow-origin"]).toBeUndefined();
    expect(corsHeaders(null, allowed)["access-control-allow-origin"]).toBeUndefined();
  });
});
