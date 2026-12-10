// Notification rules [FR-NOT-01..03]. Pure and dependency-free so Vitest can test it.
export const NOTIFICATION_KINDS = ["assessment", "payment", "tcc", "objection", "return_query", "dsr", "reminder", "support"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export const KIND_LABEL: Record<NotificationKind, string> = {
  assessment: "Assessments", payment: "Payments and receipts", tcc: "Tax clearance", objection: "Objections",
  return_query: "Returns sent back for correction", dsr: "Privacy requests", reminder: "Deadline reminders", support: "Support replies",
};
export const MAX_ATTEMPTS = 5;

/**
 * Defence in depth (Rule 6): notices are written without personal data, but anything that looks like an ID number,
 * phone number, email address or naira amount is removed before a message leaves the system.
 */
const dropControl = (s: string) => [...s].filter((ch) => { const c = ch.charCodeAt(0); return c === 10 || (c >= 32 && c !== 127); }).join("");

export function scrub(text: string): string {
  return dropControl(text.replace(/[^\S\n]+/g, " "))
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[removed]")
    .replace(/(?:₦|NGN)\s?[\d,]+(?:\.\d+)?/gi, "[amount removed]")
    .replace(/\+?\d[\d\s-]{8,}\d/g, "[removed]")
    .trim();
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The email for one notice: generic greeting, the scrubbed notice, and a link to sign in. No name, TIN or amounts. */
export function emailFor(notice: { title: string; body: string }, appUrl: string) {
  const title = scrub(notice.title).slice(0, 150);
  const body = scrub(notice.body).slice(0, 1000);
  const link = `${appUrl.replace(/\/+$/, "")}/portal/notifications`;
  return {
    subject: `GIRS e-Tax: ${title}`,
    text: `Hello,\n\n${body}\n\nSign in to see the details: ${link}\n\nGIRS will never ask for your password or a one-time code by email.\n\nYou can change which emails you receive under Notifications in the portal.`,
    html: `<p>Hello,</p><p>${esc(body)}</p><p><a href="${esc(link)}">Sign in to see the details</a></p><p style="color:#666;font-size:12px">GIRS will never ask for your password or a one-time code by email. You can change which emails you receive under Notifications in the portal.</p>`,
  };
}

export function validatePreferences(raw: unknown): { ok: true; value: { emailEnabled: boolean; muted: NotificationKind[] } } | { ok: false } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const muted = r["muted"];
  if (typeof r["emailEnabled"] !== "boolean" || !Array.isArray(muted) || muted.some((k) => !(NOTIFICATION_KINDS as readonly string[]).includes(k as string))) return { ok: false };
  return { ok: true, value: { emailEnabled: r["emailEnabled"], muted: [...new Set(muted as NotificationKind[])] } };
}

/** Next outbox state after a send attempt. Retries until MAX_ATTEMPTS, then gives up. */
export function afterAttempt(attempts: number, result: "sent" | "mocked" | { error: string }) {
  if (result === "sent" || result === "mocked") return { status: result, attempts: attempts + 1, last_error: null };
  const n = attempts + 1;
  return { status: n >= MAX_ATTEMPTS ? "failed" : "pending", attempts: n, last_error: result.error.slice(0, 100) };
}
