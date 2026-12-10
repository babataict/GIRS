/**
 * HTTP security headers and Content Security Policy for every server response [Phase 11, SRS Section 5].
 * `script-src` keeps 'unsafe-inline' because TanStack Start streams inline hydration scripts per request and the
 * theme bootstrap is inline; every other directive is strict. The Supabase project is the only API origin.
 */
export type HeaderOptions = { supabaseUrl?: string | undefined; https: boolean; dev?: boolean };

/** Lovable's editor previews the app in an iframe; nothing else may frame it. */
const FRAME_ANCESTORS = "'self' https://lovable.dev https://*.lovable.dev https://*.lovable.app";

export function contentSecurityPolicy({ supabaseUrl, https, dev = false }: HeaderOptions): string {
  let api = "";
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl);
      api = `${u.origin} wss://${u.host}`;
    }
  } catch {
    api = "";
  }
  const d: [string, string][] = [
    ["default-src", "'self'"],
    ["script-src", `'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`],
    ["style-src", "'self' 'unsafe-inline'"],
    ["font-src", "'self' data:"],
    ["img-src", "'self' data: blob:"],
    ["connect-src", `'self' ${api}${dev ? " ws: wss:" : ""}`.trim()],
    ["frame-src", "'none'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", FRAME_ANCESTORS],
    ["worker-src", "'self' blob:"],
    ["manifest-src", "'self'"],
  ];
  if (https) d.push(["upgrade-insecure-requests", ""]);
  return d.map(([k, v]) => (v ? `${k} ${v}` : k)).join("; ");
}

export function securityHeaders(o: HeaderOptions): Record<string, string> {
  const h: Record<string, string> = {
    "content-security-policy": contentSecurityPolicy(o),
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    "cross-origin-opener-policy": "same-origin",
    "x-permitted-cross-domain-policies": "none",
  };
  if (o.https) h["strict-transport-security"] = "max-age=63072000; includeSubDomains";
  return h;
}

/** Returns the response with the headers added (pages and assets alike); existing values are kept. */
export function withSecurityHeaders(response: Response, o: HeaderOptions): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(securityHeaders(o))) if (!headers.has(k)) headers.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
