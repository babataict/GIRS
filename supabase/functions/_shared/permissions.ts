// Administration permissions and custom roles [FR-ADM-01, FR-ADM-02]. Pure and dependency-free so Vitest and the browser can use it.
export const PERMISSIONS = [
  { key: "taxpayers.view", group: "Taxpayers", label: "View taxpayers", desc: "Open the taxpayer list and their details." },
  { key: "taxpayers.edit", group: "Taxpayers", label: "Edit taxpayer records", desc: "Change a taxpayer's name, LGA, status, phone and email." },
  { key: "invoices.view", group: "Invoices and payments", label: "View invoices", desc: "See every invoice and download paid receipts." },
  { key: "invoices.create", group: "Invoices and payments", label: "Create invoices", desc: "Raise an invoice for a taxpayer from the MDA catalogue." },
  { key: "invoices.pay", group: "Invoices and payments", label: "Take payment", desc: "Pay an unpaid invoice on a taxpayer's behalf." },
  { key: "invoices.cancel", group: "Invoices and payments", label: "Cancel invoices", desc: "Cancel an unpaid catalogue invoice." },
  { key: "payments.view", group: "Invoices and payments", label: "View payment log", desc: "See every payment with its reference and item." },
  { key: "mdas.manage", group: "Revenue setup", label: "Manage MDAs and fees", desc: "Add, edit, disable and delete MDAs, revenue heads and sub-heads." },
  { key: "analytics.view", group: "Reports", label: "View dashboard and analytics", desc: "Collections charts and key figures." },
  { key: "reports.view", group: "Reports", label: "View and download reports", desc: "Collections by MDA, monthly and taxpayer performance reports, with downloads." },
  { key: "users.manage", group: "Administration", label: "Manage staff accounts", desc: "Add, suspend, restore and delete staff; reset passwords." },
  { key: "roles.manage", group: "Administration", label: "Manage roles and permissions", desc: "Create roles and decide what each person may do." },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
export const PERMISSION_KEYS: string[] = PERMISSIONS.map((p) => p.key);
export const isPermission = (v: unknown): v is PermissionKey => typeof v === "string" && PERMISSION_KEYS.includes(v);

/** `"*"` means unrestricted (the built-in System Admin). */
export type Held = string[];
export const can = (held: Held | null | undefined, key: PermissionKey) => !!held && (held.includes("*") || held.includes(key));

/** A clean permission list from a request: known keys only, no duplicates, in catalogue order. Null if anything is unknown. */
export function cleanPermissions(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > PERMISSION_KEYS.length) return null;
  if (!v.every(isPermission)) return null;
  return PERMISSION_KEYS.filter((k) => (v as string[]).includes(k));
}

/** A person may only hand out permissions they hold themselves. */
export const withinHeld = (requested: string[], held: Held) => held.includes("*") || requested.every((p) => held.includes(p));

type Result<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string> };
export function validateAdminRole(r: Record<string, unknown>): Result<{ name: string; description: string; permissions: string[] }> {
  const f: Record<string, string> = {};
  const name = typeof r["name"] === "string" ? r["name"].trim().replace(/\s+/g, " ") : "";
  const description = typeof r["description"] === "string" ? r["description"].trim().slice(0, 200) : "";
  const permissions = cleanPermissions(r["permissions"]);
  if (name.length < 3 || name.length > 40) f["name"] = "Give the role a name of 3 to 40 characters";
  if (!permissions || permissions.length === 0) f["permissions"] = "Choose at least one permission";
  if (Object.keys(f).length) return { ok: false, fields: f };
  return { ok: true, value: { name, description, permissions: permissions! } };
}
