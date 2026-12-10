import { allowedOrigins, corsHeaders } from "./cors.ts";

/** JSON replies with CORS for allowed origins only; origin checks happen before any work. */
export function httpContext(req: Request, rawOrigins: string | undefined) {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin, allowedOrigins(rawOrigins));
  const reply = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
    Response.json(data, { status, headers: { "cache-control": "no-store", ...cors, ...extra } });
  const originRejected = Boolean(origin && !cors["access-control-allow-origin"]);
  return { reply, cors, originRejected };
}
