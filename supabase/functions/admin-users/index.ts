// POST /functions/v1/admin-users [FR-ADM-01..04, SR-16]   system admin with MFA only
// Body: { action, ... } where action is
//   list                                   staff accounts (never taxpayer accounts)
//   create { fullName, email, role, lgas, reason }   creates the account; returns a one-time temporary password
//   request-role { userId, role, lgas, reason }      changes the role / LGAs at once
//   reset-password { userId }                        new one-time temporary password for a staff account
//   set-status { userId, status: suspended | deactivated }   immediate; ends sign-in at once
//   reactivate { userId, reason }                     restores access at once
//   delete { userId }                                 deletes a staff account (soft delete in Auth keeps record references)
//   security-setting { key, value }                  idle timeouts
//   roles-list / role-save { id?, name, description, permissions } / role-delete { id }     custom roles (roles.manage)
//   create and request-role also take { adminRoleId?, permissions? } for System Admin accounts: a custom role and/or an own permission list
// A single admin acts alone (project owner's decision, 2026-11-03); every change is audited to that admin.
// Temporary passwords are returned once to the admin's browser and never stored or logged.
import { authenticate } from "../_shared/auth.ts";
import { BAN_FOREVER, mapAdminError, tempPassword, validateCreateStaff, validateRoleChange, validateSecuritySetting } from "../_shared/admin.ts";
import { isUuid } from "../_shared/filing.ts";
import { createRuntime, handlePost } from "../_shared/runtime.ts";
import { cleanPermissions, validateAdminRole, withinHeld, type Held } from "../_shared/permissions.ts";

const rt = createRuntime();
const STAFF = ["tax_officer", "dpo", "system_admin"];

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (caller.role !== "system_admin" || caller.aal !== "aal2") return reply({ error: "forbidden" }, 403);
    const { data: me } = await admin.from("profiles").select("status").eq("id", caller.userId).maybeSingle();
    if (me?.status !== "active") return reply({ error: "forbidden" }, 403);

    const b = (body ?? {}) as Record<string, unknown>;
    const actor = caller.userId;
    const fail = (e: { code?: string; message?: string }) => { const [c, s] = mapAdminError(e); return reply({ error: c }, s); };
    const invalid = (fields: Record<string, string>) => reply({ error: "validation", fields }, 422);
    const { data: heldRaw } = await admin.rpc("permissions_of", { p_user: actor });
    const held: Held = Array.isArray(heldRaw) ? (heldRaw as string[]) : [];
    const has = (k: string) => held.includes("*") || held.includes(k);
    const action = typeof b["action"] === "string" ? b["action"] : "";
    const need = action === "list" ? (has("users.manage") || has("roles.manage")) : action.startsWith("role") ? has("roles.manage") : has("users.manage");
    if (!need) return reply({ error: "forbidden" }, 403);

    /** Which custom role / permission list a System Admin account gets. Anyone may only hand out what they hold. */
    const permissionsFor = async (role: string): Promise<{ adminRoleId: string | null; permissions: string[] | null } | Response> => {
      if (role !== "system_admin") return { adminRoleId: null, permissions: null };
      const roleId = b["adminRoleId"] == null || b["adminRoleId"] === "" ? null : b["adminRoleId"];
      const own = b["permissions"] == null ? null : cleanPermissions(b["permissions"]);
      if (roleId !== null && !isUuid(roleId)) return invalid({ adminRoleId: "Invalid role" });
      if (b["permissions"] != null && (own === null || own.length === 0)) return invalid({ permissions: "Choose at least one permission" });
      if (!has("roles.manage") && (roleId !== null || own !== null)) return reply({ error: "forbidden" }, 403);
      let base: string[] | null = null;
      if (roleId !== null) {
        const { data: r } = await admin.from("admin_roles").select("permissions").eq("id", roleId).maybeSingle();
        if (!r) return reply({ error: "not_found" }, 404);
        base = r.permissions as string[];
      }
      const effective = own ?? base;                       // null = unrestricted
      if (effective === null && !held.includes("*")) return reply({ error: "forbidden" }, 403);
      if (effective !== null && !withinHeld(effective, held)) return reply({ error: "forbidden" }, 403);
      const same = own !== null && base !== null && own.length === base.length && own.every((x) => base!.includes(x));
      return { adminRoleId: roleId, permissions: own !== null && !same ? own : null };
    };
    const ban = (userId: string, on: boolean) => admin.auth.admin.updateUserById(userId, { ban_duration: on ? BAN_FOREVER : "none" });

    switch (b["action"]) {
      case "list": {
        const [{ data: roles }, { data: profiles }, { data: lgas }, { data: requests }] = await Promise.all([
          admin.from("user_roles").select("user_id, role, admin_role_id, permissions"),
          admin.from("profiles").select("id, full_name, status"),
          admin.from("staff_assignments").select("user_id, lga"),
          admin.from("role_change_requests").select("id, target_user, kind, requested_role, requested_lgas, previous_role, previous_lgas, requested_by, reason, status, created_at").eq("status", "pending"),
        ]);
        const pendingTargets = new Set((requests ?? []).map((r) => r.target_user));
        const staffIds = new Set((roles ?? []).filter((r) => STAFF.includes(r.role) || pendingTargets.has(r.user_id)).map((r) => r.user_id));
        const users: Record<string, { email: string | null; last: string | null; mfa: boolean }> = {};
        for (let page = 1; page < 50; page++) {
          const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
          for (const u of data?.users ?? []) if (staffIds.has(u.id)) users[u.id] = { email: u.email ?? null, last: u.last_sign_in_at ?? null, mfa: (u.factors ?? []).some((f) => f.status === "verified") };
          if (!data || data.users.length < 200) break;
        }
        const { data: customRoles } = await admin.from("admin_roles").select("id, name, description, permissions, created_at").order("name");
        const roleById = new Map((customRoles ?? []).map((r) => [r.id, r]));
        const staff = [...staffIds].map((id) => ({
          id, name: profiles?.find((p) => p.id === id)?.full_name ?? null, status: profiles?.find((p) => p.id === id)?.status ?? "active",
          role: roles?.find((r) => r.user_id === id)?.role ?? null,
          adminRoleId: roles?.find((r) => r.user_id === id)?.admin_role_id ?? null, permissions: (roles?.find((r) => r.user_id === id)?.permissions as string[] | null) ?? null,
          lgas: (lgas ?? []).filter((l) => l.user_id === id).map((l) => l.lga).sort(),
          ...(users[id] ?? { email: null, last: null, mfa: false }), isMe: id === actor,
        }));
        const named = (id: string) => staff.find((s) => s.id === id)?.name ?? null;
        const holders = new Map<string, number>();
        for (const r of roles ?? []) if (r.admin_role_id) holders.set(r.admin_role_id, (holders.get(r.admin_role_id) ?? 0) + 1);
        return reply({ ok: true, held, roles: (customRoles ?? []).map((r) => ({ ...r, holders: holders.get(r.id) ?? 0 })), staff, requests: (requests ?? []).map((r) => ({ ...r, targetName: named(r.target_user), requestedByName: named(r.requested_by), mine: r.requested_by === actor })) });
      }

      case "create": {
        const v = validateCreateStaff(b);
        if (!v.ok) return invalid(v.fields);
        const perms = await permissionsFor(v.value.role);
        if (perms instanceof Response) return perms;
        const pw = tempPassword();
        const { data: created, error } = await admin.auth.admin.createUser({
          email: v.value.email, password: pw, email_confirm: true, user_metadata: { full_name: v.value.fullName },
        });
        if (error || !created.user) return reply({ error: /already|registered|exists/i.test(error?.message ?? "") ? "email_in_use" : "server_error" }, error ? 409 : 500);
        const uid = created.user.id;
        await admin.from("profiles").update({ full_name: v.value.fullName, status: "pending" }).eq("id", uid);
        const { error: aerr } = await admin.rpc("admin_apply", {
          p_actor: actor, p_target: uid, p_kind: "grant", p_role: v.value.role, p_lgas: v.value.lgas, p_reason: v.value.reason || "New staff account",
        });
        if (aerr) { await admin.auth.admin.deleteUser(uid); return fail(aerr); }
        const set = await admin.rpc("admin_set_permissions", { p_actor: actor, p_target: uid, p_admin_role: perms.adminRoleId, p_permissions: perms.permissions });
        if (set.error) { await admin.auth.admin.deleteUser(uid); return fail(set.error); }
        return reply({ ok: true, userId: uid, email: v.value.email, temporaryPassword: pw });
      }

      case "request-role": {
        if (!isUuid(b["userId"])) return invalid({ userId: "Invalid user" });
        const v = validateRoleChange(b);
        if (!v.ok) return invalid(v.fields);
        const perms = await permissionsFor(v.value.role);
        if (perms instanceof Response) return perms;
        const { error } = await admin.rpc("admin_apply", { p_actor: actor, p_target: b["userId"], p_kind: "grant", p_role: v.value.role, p_lgas: v.value.lgas, p_reason: v.value.reason });
        if (error) return fail(error);
        const set = await admin.rpc("admin_set_permissions", { p_actor: actor, p_target: b["userId"], p_admin_role: perms.adminRoleId, p_permissions: perms.permissions });
        return set.error ? fail(set.error) : reply({ ok: true });
      }

      case "reactivate": {
        if (!isUuid(b["userId"])) return invalid({ userId: "Invalid user" });
        const reason = typeof b["reason"] === "string" ? b["reason"].trim().slice(0, 500) : "";
        if (reason.length < 5) return invalid({ reason: "Say why access should be restored" });
        const { error } = await admin.rpc("admin_apply", { p_actor: actor, p_target: b["userId"], p_kind: "reactivate", p_role: null, p_lgas: null, p_reason: reason });
        if (error) return fail(error);
        await ban(b["userId"] as string, false);
        return reply({ ok: true });
      }

      case "reset-password": {
        if (!isUuid(b["userId"])) return invalid({ userId: "Invalid user" });
        if (b["userId"] === actor) return reply({ error: "self_change" }, 403);
        const { data: r } = await admin.from("user_roles").select("role").eq("user_id", b["userId"]).maybeSingle();
        if (!r || !STAFF.includes(r.role)) return reply({ error: "not_staff" }, 403);
        const pw = tempPassword();
        const { error } = await admin.auth.admin.updateUserById(b["userId"] as string, { password: pw });
        return error ? reply({ error: "server_error" }, 500) : reply({ ok: true, temporaryPassword: pw });
      }

      case "delete": {
        if (!isUuid(b["userId"])) return invalid({ userId: "Invalid user" });
        const { error } = await admin.rpc("admin_delete_staff", { p_actor: actor, p_target: b["userId"] });
        if (error) return fail(error);
        // Soft delete: sign-in removed for good, while assessments or decisions this person made keep their reference.
        const del = await admin.auth.admin.deleteUser(b["userId"] as string, true);
        if (del.error) return reply({ error: "server_error" }, 500);
        return reply({ ok: true });
      }

      case "set-status": {
        if (!isUuid(b["userId"]) || (b["status"] !== "suspended" && b["status"] !== "deactivated")) return invalid({ status: "Choose suspend or deactivate" });
        const { error } = await admin.rpc("admin_set_status", { p_actor: actor, p_target: b["userId"], p_status: b["status"] });
        if (error) return fail(error);
        await ban(b["userId"] as string, true); // ends sign-in and token refresh at once
        return reply({ ok: true });
      }

      case "security-setting": {
        const { data: rows } = await admin.from("security_settings").select("key, min_value, max_value");
        const bounds = Object.fromEntries((rows ?? []).map((r) => [r.key, [r.min_value, r.max_value] as [number, number]]));
        const v = validateSecuritySetting(b, bounds);
        if (!v.ok) return invalid(v.fields);
        const { error } = await admin.rpc("admin_save_security_setting", { p_actor: actor, p_key: v.value.key, p_value: v.value.value });
        return error ? fail(error) : reply({ ok: true });
      }

      case "role-save": {
        const v = validateAdminRole(b);
        if (!v.ok) return invalid(v.fields);
        if (!withinHeld(v.value.permissions, held)) return reply({ error: "forbidden" }, 403);
        const id = b["id"] == null ? null : isUuid(b["id"]) ? (b["id"] as string) : false;
        if (id === false) return invalid({ id: "Invalid role" });
        const { data, error } = await admin.rpc("admin_role_save", { p_actor: actor, p_id: id, p_name: v.value.name, p_description: v.value.description, p_permissions: v.value.permissions });
        return error ? (error.code === "23505" ? reply({ error: "name_in_use" }, 409) : fail(error)) : reply({ ok: true, id: data });
      }

      case "role-delete": {
        if (!isUuid(b["id"])) return invalid({ id: "Invalid role" });
        const { error } = await admin.rpc("admin_role_delete", { p_actor: actor, p_id: b["id"] });
        return error ? fail(error) : reply({ ok: true });
      }

      default:
        return invalid({ action: "Unknown action" });
    }
  }),
);
