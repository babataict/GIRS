// POST /functions/v1/payments [FR-PAY-01..04, UC-05]
// Taxpayer (owner of the assessment):
//   { action: "initiate", assessmentId, method } -> { authorizationUrl, reference }
//   { action: "verify", reference }              -> { status }   (asks Paystack; never trusts the browser)
//   { action: "receipt", paymentId }              -> { filename, pdfBase64 }
//   { action: "invoice-create", subheadId, amountKobo?, note?, dueDate? } -> { invoice: { id, reference, amountKobo } }   (own account only)
//   { action: "invoice-pay", invoiceId, method }  -> { authorizationUrl, reference }
// System admin (any taxpayer's invoice, assessment or catalogue invoice):
//   { action: "admin-initiate", kind: "assessment" | "revenue", id, method } / { action: "admin-verify", reference } / { action: "admin-receipt", paymentId }
// Card details never touch our servers: Paystack's hosted checkout collects them. The amount comes from the
// invoice in the database. Payment is confirmed by the signed webhook or by `verify`, through one idempotent function.
import { authenticate } from "../_shared/auth.ts";
import { buildReceipt, createPaymentRow, gatewayProblem, startCheckout, verifyWithGateway, type Out } from "../_shared/checkout.ts";
import { isMethod, isPaymentReference, mapPayError, type Method } from "../_shared/paystack.ts";
import { isUuid } from "../_shared/filing.ts";
import { bucketKey } from "../_shared/publicpay.ts";
import { mapRevenueError, validateInvoice } from "../_shared/revenue.ts";
import { createRuntime, env, handlePost, TAXPAYER_ROLES, taxpayerForUser } from "../_shared/runtime.ts";

const rt = createRuntime();
const send = (reply: (d: unknown, s?: number) => Response, o: Out) => reply(o.body, o.status);

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    const b = (body ?? {}) as Record<string, unknown>;

    // ---- System admin: any taxpayer's invoice ------------------------------------------------------------------
    if (typeof b["action"] === "string" && b["action"].startsWith("admin-")) {
      if (caller.role !== "system_admin" || !caller.mfaOk) return reply({ error: "forbidden" }, 403);
      const perm = b["action"] === "admin-initiate" ? "invoices.pay" : "invoices.view";
      const { data: ok } = await admin.rpc("has_permission", { p_user: caller.userId, p_perm: perm });
      if (ok !== true) return reply({ error: "forbidden" }, 403);
      if (b["action"] === "admin-initiate") {
        if (gatewayProblem()) return reply({ error: "payments_not_configured" }, 503);
        if ((b["kind"] !== "assessment" && b["kind"] !== "revenue") || !isUuid(b["id"]) || !isMethod(b["method"])) return reply({ error: "validation", fields: { method: "Choose a payment method" } }, 422);
        const made = await createPaymentRow<{ id: string; amount_kobo: number; taxpayer_id: string; label?: string }>((reference) =>
          admin.rpc("admin_create_payment", { p_actor: caller.userId, p_kind: b["kind"] as string, p_id: b["id"] as string, p_method: b["method"] as string, p_reference: reference }));
        if ("error" in made) { const [code, status] = mapPayError(made.error); return reply({ error: code }, status); }
        return send(reply, await startCheckout(admin, {
          reference: made.reference, amountKobo: made.row.amount_kobo, customer: made.row.taxpayer_id, method: b["method"] as Method,
          callbackPath: "/staff/invoices", label: made.row.label ?? "invoice",
        }));
      }
      if (b["action"] === "admin-verify") {
        if (!isPaymentReference(b["reference"])) return reply({ error: "validation" }, 422);
        return send(reply, await verifyWithGateway(admin, b["reference"], { kind: "any" }));
      }
      if (b["action"] === "admin-receipt") {
        if (!isUuid(b["paymentId"])) return reply({ error: "validation" }, 422);
        return send(reply, await buildReceipt(admin, { paymentId: b["paymentId"] }, { kind: "any" }));
      }
      return reply({ error: "validation", fields: { action: "Unknown action" } }, 422);
    }

    // ---- Taxpayer: their own assessments and invoices ------------------------------------------------------------------------
    if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);
    const tp = await taxpayerForUser(admin, caller.userId);
    if (!tp) return reply({ error: "forbidden" }, 403);

    if (b["action"] === "initiate") {
      if (gatewayProblem()) return reply({ error: "payments_not_configured" }, 503);
      if (!isUuid(b["assessmentId"]) || !isMethod(b["method"])) return reply({ error: "validation", fields: { method: "Choose a payment method" } }, 422);
      if (tp.status !== "active") return reply({ error: "account_not_active" }, 403);
      const made = await createPaymentRow<{ id: string; amount_kobo: number; assessment_reference?: string }>((reference) =>
        admin.rpc("create_payment", { p_actor: caller.userId, p_assessment: b["assessmentId"] as string, p_method: b["method"] as string, p_reference: reference }));
      if ("error" in made) { const [code, status] = mapPayError(made.error); return reply({ error: code }, status); }
      return send(reply, await startCheckout(admin, {
        reference: made.reference, amountKobo: made.row.amount_kobo, customer: tp.id, method: b["method"] as Method,
        callbackPath: "/portal/payments", label: made.row.assessment_reference ?? "assessment",
      }));
    }

    if (b["action"] === "invoice-create") {
      if (tp.status !== "active") return reply({ error: "account_not_active" }, 403);
      // The taxpayer always comes from the session, whatever the request says.
      const v = validateInvoice({ ...b, taxpayerId: tp.id });
      if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
      const { data: okRate } = await admin.rpc("rate_limit_hit", { p_key: await bucketKey("invoice", caller.userId, env("DOC_SIGNING_KEY") ?? ""), p_limit: 20, p_window_seconds: 3600 });
      if (okRate === false) return reply({ error: "rate_limited" }, 429);
      const { data, error } = await admin.rpc("taxpayer_create_invoice", {
        p_actor: caller.userId, p_taxpayer: tp.id, p_subhead: v.value.subheadId, p_amount_kobo: v.value.amountKobo, p_note: v.value.note, p_due: v.value.dueDate,
      });
      if (error) { const [code, status] = mapRevenueError(error); return reply({ error: code }, status); }
      const inv = data?.[0];
      return reply({ ok: true, invoice: { id: inv?.id, reference: inv?.reference, amountKobo: inv?.amount_kobo } });
    }

    if (b["action"] === "invoice-pay") {
      if (gatewayProblem()) return reply({ error: "payments_not_configured" }, 503);
      if (!isUuid(b["invoiceId"]) || !isMethod(b["method"])) return reply({ error: "validation", fields: { method: "Choose a payment method" } }, 422);
      if (tp.status !== "active") return reply({ error: "account_not_active" }, 403);
      const made = await createPaymentRow<{ id: string; amount_kobo: number; label?: string }>((reference) =>
        admin.rpc("taxpayer_pay_invoice", { p_actor: caller.userId, p_invoice: b["invoiceId"] as string, p_method: b["method"] as string, p_reference: reference }));
      if ("error" in made) { const [code, status] = mapPayError(made.error); return reply({ error: code }, status); }
      return send(reply, await startCheckout(admin, {
        reference: made.reference, amountKobo: made.row.amount_kobo, customer: tp.id, method: b["method"] as Method,
        callbackPath: "/portal/invoices", label: made.row.label ?? "invoice",
      }));
    }

    if (b["action"] === "verify") {
      if (!isPaymentReference(b["reference"])) return reply({ error: "validation" }, 422);
      return send(reply, await verifyWithGateway(admin, b["reference"], { kind: "owner", taxpayerId: tp.id }));
    }

    if (b["action"] === "receipt") {
      if (!isUuid(b["paymentId"])) return reply({ error: "validation" }, 422);
      return send(reply, await buildReceipt(admin, { paymentId: b["paymentId"] }, { kind: "owner", taxpayerId: tp.id }));
    }

    return reply({ error: "validation", fields: { action: "Unknown action" } }, 422);
  }),
);
