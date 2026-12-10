// POST /functions/v1/admin-tax-rules [FR-ADM-05]
// Body: { id?, taxType, effectiveFrom, effectiveTo?, rateBps?, flatKobo?, thresholdKobo?, label?, note? }
// Creates or updates a tax rule. System administrators only, and only with MFA (aal2).
// Body { setting, valueKobo } instead changes an admin setting (the administrator-approval threshold) [FR-ASMT-02].
// The change is attributed to the acting admin in the audit log (admin_save_tax_rule).
import { authenticate } from "../_shared/auth.ts";
import { SETTING_KEYS } from "../_shared/cases.ts";
import { isUuid, MAX_KOBO, TAX_TYPE_IDS } from "../_shared/filing.ts";
import { createRuntime, handlePost } from "../_shared/runtime.ts";

const rt = createRuntime();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: unknown): s is string => typeof s === "string" && DATE.test(s) && !Number.isNaN(Date.parse(s));
const optKobo = (v: unknown) => v === undefined || v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_KOBO);

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (caller.role !== "system_admin" || caller.aal !== "aal2") return reply({ error: "forbidden" }, 403);

    const b = (body ?? {}) as Record<string, unknown>;

    if (b["setting"] !== undefined) {
      if (!(SETTING_KEYS as readonly string[]).includes(b["setting"] as string)) return reply({ error: "validation", fields: { setting: "Unknown setting" } }, 422);
      if (!optKobo(b["valueKobo"]) || b["valueKobo"] == null) return reply({ error: "validation", fields: { valueKobo: "Enter a valid amount" } }, 422);
      const { error } = await admin.rpc("admin_save_setting", { p_actor: caller.userId, p_key: b["setting"] as string, p_value_kobo: b["valueKobo"] as number });
      if (error) return reply({ error: error.message.includes("setting_not_found") ? "not_found" : "server_error" }, error.message.includes("setting_not_found") ? 404 : 500);
      return reply({ ok: true });
    }
    const fields: Record<string, string> = {};
    if (!(TAX_TYPE_IDS as readonly string[]).includes(b["taxType"] as string)) fields["taxType"] = "Choose a tax type";
    if (!validDate(b["effectiveFrom"])) fields["effectiveFrom"] = "Enter a start date";
    if (b["effectiveTo"] != null && (!validDate(b["effectiveTo"]) || (validDate(b["effectiveFrom"]) && b["effectiveTo"] < b["effectiveFrom"]))) fields["effectiveTo"] = "End date must be on or after the start date";
    const rate = b["rateBps"];
    if (rate != null && (typeof rate !== "number" || !Number.isInteger(rate) || rate < 0 || rate > 10000)) fields["rateBps"] = "Rate must be 0 to 100%";
    if (!optKobo(b["flatKobo"])) fields["flatKobo"] = "Enter a valid amount";
    if (!optKobo(b["thresholdKobo"])) fields["thresholdKobo"] = "Enter a valid amount";
    if (rate == null && b["flatKobo"] == null) fields["rateBps"] = "Set a rate, a flat amount, or both";
    if (b["id"] != null && !isUuid(b["id"])) fields["id"] = "Invalid rule";
    const label = typeof b["label"] === "string" ? b["label"].trim().slice(0, 80) : null;
    const note = typeof b["note"] === "string" ? b["note"].trim().slice(0, 300) : null;
    if (Object.keys(fields).length) return reply({ error: "validation", fields }, 422);

    const { data, error } = await admin.rpc("admin_save_tax_rule", {
      p_actor: caller.userId,
      p_id: (b["id"] as string | undefined) ?? null,
      p_tax_type: b["taxType"] as string,
      p_effective_from: b["effectiveFrom"] as string,
      p_effective_to: (b["effectiveTo"] as string | null | undefined) ?? null,
      p_rate_bps: (rate as number | null | undefined) ?? null,
      p_flat_kobo: (b["flatKobo"] as number | null | undefined) ?? null,
      p_threshold_kobo: (b["thresholdKobo"] as number | null | undefined) ?? null,
      p_label: label || null,
      p_note: note || null,
    });
    if (error) {
      if (error.code === "23P01") return reply({ error: "overlaps_existing_rule" }, 409);
      if (error.message.includes("rule_not_found")) return reply({ error: "not_found" }, 404);
      if (error.code === "23514") return reply({ error: "validation", fields: { rateBps: "Values are out of range" } }, 422);
      return reply({ error: "server_error" }, 500);
    }
    return reply({ ok: true, id: data });
  }),
);
