// POST /functions/v1/admin-revenue   system admin with a verified (MFA) session only
// Body: { action, ... } where action is
//   mda-save { id?, code, name, active? }                       head-save { id?, mdaId, code, name, active? }
//   subhead-save { id?, headId, code, name, amountType: "fixed" | "variable", fixedKobo?, minKobo?, maxKobo?, active? }
//   set-active { table, id, active }                            enable or disable an MDA, head or sub-head (nothing is deleted)
//   delete { table, id }                                        delete an MDA, head or sub-head (and what is under it); blocked while unpaid invoices use it
//   invoice-create { taxpayerId, subheadId, amountKobo?, note?, dueDate? }     invoice for a taxpayer from the catalogue
//   invoice-cancel { invoiceId }                                cancel an unpaid catalogue invoice
// Every write is audited to the acting admin by the database functions.
import { authenticate } from "../_shared/auth.ts";
import { isUuid } from "../_shared/filing.ts";
import { CATALOGUE_TABLES, mapRevenueError, validateHead, validateInvoice, validateMda, validateSubhead } from "../_shared/revenue.ts";
import { createRuntime, handlePost } from "../_shared/runtime.ts";
import type { PermissionKey } from "../_shared/permissions.ts";

const rt = createRuntime();

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (caller.role !== "system_admin" || !caller.mfaOk) return reply({ error: "forbidden" }, 403);
    const b = (body ?? {}) as Record<string, unknown>;
    const actor = caller.userId;
    const fail = (e: { code?: string; message?: string }) => { const [c, s] = mapRevenueError(e); return reply({ error: c }, s); };
    const invalid = (fields: Record<string, string>) => reply({ error: "validation", fields }, 422);
    const optId = (): string | null | false => (b["id"] == null ? null : isUuid(b["id"]) ? (b["id"] as string) : false);
    const save = async (table: string, id: string | null, row: Record<string, unknown>) => {
      const { data, error } = await admin.rpc("revenue_save", { p_actor: actor, p_table: table, p_id: id, p_row: row });
      return error ? fail(error) : reply({ ok: true, id: data });
    };

    const allowed = async (perm: PermissionKey) => {
      const { data } = await admin.rpc("has_permission", { p_user: actor, p_perm: perm });
      return data === true;
    };
    const need: Record<string, PermissionKey> = { "invoice-create": "invoices.create", "invoice-cancel": "invoices.cancel" };
    if (!(await allowed(need[b["action"] as string] ?? "mdas.manage"))) return reply({ error: "forbidden" }, 403);

    switch (b["action"]) {
      case "mda-save": {
        const id = optId(); if (id === false) return invalid({ id: "Invalid MDA" });
        const v = validateMda(b);
        return v.ok ? save("mdas", id, v.value) : invalid(v.fields);
      }
      case "head-save": {
        const id = optId(); if (id === false) return invalid({ id: "Invalid revenue head" });
        const v = validateHead(b);
        return v.ok ? save("revenue_heads", id, v.value) : invalid(v.fields);
      }
      case "subhead-save": {
        const id = optId(); if (id === false) return invalid({ id: "Invalid sub-head" });
        const v = validateSubhead(b);
        return v.ok ? save("revenue_subheads", id, v.value) : invalid(v.fields);
      }
      case "set-active": {
        if (!(CATALOGUE_TABLES as readonly string[]).includes(b["table"] as string) || !isUuid(b["id"]) || typeof b["active"] !== "boolean") return invalid({ id: "Invalid request" });
        return save(b["table"] as string, b["id"] as string, { active: b["active"] });
      }
      case "delete": {
        if (!(CATALOGUE_TABLES as readonly string[]).includes(b["table"] as string) || !isUuid(b["id"])) return invalid({ id: "Invalid request" });
        const { error } = await admin.rpc("revenue_delete", { p_actor: actor, p_table: b["table"] as string, p_id: b["id"] as string });
        return error ? fail(error) : reply({ ok: true });
      }
      case "invoice-create": {
        const v = validateInvoice(b);
        if (!v.ok) return invalid(v.fields);
        const { data, error } = await admin.rpc("admin_create_invoice", {
          p_actor: actor, p_taxpayer: v.value.taxpayerId, p_subhead: v.value.subheadId, p_amount_kobo: v.value.amountKobo, p_note: v.value.note, p_due: v.value.dueDate,
        });
        return error ? fail(error) : reply({ ok: true, invoice: { id: data?.[0]?.id, reference: data?.[0]?.reference } });
      }
      case "invoice-cancel": {
        if (!isUuid(b["invoiceId"])) return invalid({ invoiceId: "Invalid invoice" });
        const { error } = await admin.rpc("admin_cancel_invoice", { p_actor: actor, p_invoice: b["invoiceId"] });
        return error ? fail(error) : reply({ ok: true });
      }
      default:
        return invalid({ action: "Unknown action" });
    }
  }),
);
