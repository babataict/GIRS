// Live verification of Phase 9 (administration): staff lifecycle, single-admin role changes, suspension that ends
// sign-in, security settings, the audit viewer and chain check, and that administrators cannot read taxpayer PII.
// A temporary second administrator is created directly as a test fixture (the four-eyes rule needs two people).
// Usage: npm run verify:phase9   (reads .env.local)
import { admin, anonClient, asUser, callFn, check, claims, finish, login, makeTaxpayer, password, sweepFilers, upgradeToAal2 } from "./lib/live.mjs";

const enrolled = [];
const temp = [];
const stamp = String(Date.now()).slice(-6);
async function aal2(email) {
  const s = (await login(email)).body.session;
  const c = await asUser(s);
  const up = await upgradeToAal2(c); enrolled.push(c, up.factorId);
  return { token: up.session.access_token, noMfa: s.access_token, client: await asUser(up.session), id: claims(up.session.access_token).sub };
}
const canSignIn = async (email) => (await login(email)).status === 200;

await sweepFilers();
let A, a1, a2, officer, dpo;
try {
  A = await makeTaxpayer("a");
  // Fixture: a second active administrator.
  const email2 = `admin2-${stamp}@demo.girs.example`;
  const { data: u2 } = await admin.auth.admin.createUser({ email: email2, password, email_confirm: true, user_metadata: { full_name: "Test Admin Two" } });
  temp.push(u2.user.id);
  await admin.from("user_roles").upsert({ user_id: u2.user.id, role: "system_admin" });
  await admin.from("profiles").update({ full_name: "Test Admin Two", status: "active" }).eq("id", u2.user.id);
  a1 = await aal2("admin@demo.girs.example");
  a2 = await aal2(email2);
  officer = await aal2("officer@demo.girs.example");
  dpo = await aal2("dpo@demo.girs.example");
  const act = (token, action, payload = {}) => callFn("admin-users", { action, ...payload }, token);

  // 1. Access
  check("only a system admin with MFA can use the admin console", (await act(officer.token, "list")).status === 403 && (await act(a1.noMfa, "list")).status === 403);
  const list = await act(a1.token, "list");
  check("the staff list shows staff and never taxpayer accounts", list.status === 200 && list.body.staff.some((s) => s.role === "dpo") && !list.body.staff.some((s) => s.email === A.email) && !JSON.stringify(list.body).includes(A.email));

  // 2. A single admin creates staff, with a one-time temporary password [FR-ADM-01]
  const newEmail = `newstaff-${stamp}@demo.girs.example`;
  check("validation: a valid email and LGAs for officers (422)", (await act(a1.token, "create", { fullName: "New Officer", email: "nope", role: "tax_officer", lgas: ["Gombe"] })).status === 422 && (await act(a1.token, "create", { fullName: "New Officer", email: newEmail, role: "tax_officer", lgas: [] })).status === 422);
  const cr = await act(a1.token, "create", { fullName: "Test New Officer", email: newEmail, role: "tax_officer", lgas: ["Gombe"], reason: "New hire" });
  temp.push(cr.body.userId);
  const tempPw = cr.body.temporaryPassword;
  check("the account is created at once, active, with the role and LGAs", cr.status === 200 && /^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/.test(tempPw ?? "")
    && (await admin.from("profiles").select("status").eq("id", cr.body.userId).single()).data.status === "active"
    && (await admin.from("user_roles").select("role").eq("user_id", cr.body.userId).single()).data.role === "tax_officer"
    && ((await admin.from("staff_assignments").select("lga").eq("user_id", cr.body.userId)).data ?? []).map((x) => x.lga).join() === "Gombe", JSON.stringify({ ...cr.body, temporaryPassword: tempPw ? "(set)" : null }));
  const s1 = await login(newEmail, tempPw);
  check("the new officer signs in with the temporary password and gets the right role", s1.status === 200 && claims(s1.body.session.access_token).app_role === "tax_officer", String(s1.status));
  check("the change is recorded with the acting admin", (await admin.from("role_change_requests").select("requested_by, decided_by, status").eq("target_user", cr.body.userId).eq("status", "approved")).data?.some((r) => r.requested_by === a1.id && r.decided_by === a1.id));
  const rp = await act(a1.token, "reset-password", { userId: cr.body.userId });
  check("an admin can issue a new temporary password; the old one stops working", rp.status === 200 && rp.body.temporaryPassword !== tempPw && (await login(newEmail, rp.body.temporaryPassword)).status === 200 && (await login(newEmail, tempPw)).status !== 200);
  await admin.auth.admin.updateUserById(cr.body.userId, { password }); // back to the demo password for the checks below

  // 3. Role changes apply at once [FR-ADM-02]
  const rc = await act(a1.token, "request-role", { userId: cr.body.userId, role: "supervisor", lgas: ["Gombe", "Akko"], reason: "Promotion" });
  check("a role change applies immediately", rc.status === 200 && (await admin.from("user_roles").select("role").eq("user_id", cr.body.userId).single()).data.role === "supervisor");
  check("admins cannot change their own account or reset their own password (403)", (await act(a1.token, "request-role", { userId: a1.id, role: "dpo", lgas: [], reason: "Self promotion" })).body.error === "self_change" && (await act(a1.token, "set-status", { userId: a1.id, status: "suspended" })).body.error === "self_change" && (await act(a1.token, "reset-password", { userId: a1.id })).status === 403);
  check("taxpayer accounts are out of reach (403)", (await act(a1.token, "request-role", { userId: claims(A.token).sub, role: "dpo", lgas: [], reason: "Escalate a taxpayer" })).body.error === "not_staff" && (await act(a1.token, "set-status", { userId: claims(A.token).sub, status: "suspended" })).body.error === "not_staff" && (await act(a1.token, "reset-password", { userId: claims(A.token).sub })).status === 403);

  // 4. Suspension ends sign-in at once; restoring is immediate too [FR-ADM-01]
  check("suspending is immediate and blocks sign-in", (await act(a1.token, "set-status", { userId: cr.body.userId, status: "suspended" })).status === 200 && !(await canSignIn(newEmail)));
  check("restoring access applies at once and sign-in works again", (await act(a1.token, "reactivate", { userId: cr.body.userId, reason: "Investigation closed" })).status === 200 && await canSignIn(newEmail));
  check("deactivation also blocks sign-in", (await act(a2.token, "set-status", { userId: cr.body.userId, status: "deactivated" })).status === 200 && !(await canSignIn(newEmail)));
  const aud = (await admin.from("audit_log").select("actor_id, table_name").eq("record_id", cr.body.userId).eq("table_name", "user_roles").order("seq", { ascending: false }).limit(1)).data;
  check("role changes are audited to the acting admin", aud?.[0]?.actor_id === a1.id, JSON.stringify(aud));
  const stats = await a1.client.rpc("admin_platform_stats");
  check("the admin overview shows live platform counts without taxpayer details", !stats.error && typeof stats.data?.taxpayers?.total === "number" && !JSON.stringify(stats.data).includes(A.email) && !JSON.stringify(stats.data).includes(A.tin));
  check("non-admins cannot read the platform overview", !!(await officer.client.rpc("admin_platform_stats")).error && !!(await A.client.rpc("admin_platform_stats")).error);

  // 5. Security settings [FR-ADM-04]
  check("everyone signed in can read the timeouts", ((await officer.client.from("security_settings").select("key")).data ?? []).length === 2);
  check("non-admins cannot change them, and values are bounded", (await callFn("admin-users", { action: "security-setting", key: "staff_idle_minutes", value: 20 }, officer.token)).status === 403 && (await act(a1.token, "security-setting", { key: "staff_idle_minutes", value: 600 })).status === 422);
  const ss = await act(a1.token, "security-setting", { key: "staff_idle_minutes", value: 20 });
  check("an admin changes the staff timeout (audited)", ss.status === 200 && (await admin.from("security_settings").select("value, updated_by").eq("key", "staff_idle_minutes").single()).data.updated_by === a1.id);
  await act(a1.token, "security-setting", { key: "staff_idle_minutes", value: 15 });
  check("officers cannot write settings directly", !!(await officer.client.from("security_settings").update({ value: 60 }).eq("key", "staff_idle_minutes")).error || (await admin.from("security_settings").select("value").eq("key", "staff_idle_minutes").single()).data.value === 15);

  // 6. Audit viewer and chain [FR-ADM-05]
  check("admins cannot read the audit table directly", ((await a1.client.from("audit_log").select("seq").limit(5)).data ?? []).length === 0);
  const view = await a1.client.rpc("audit_search", { p_table: "taxpayers", p_limit: 200 });
  const leaks = (view.data ?? []).filter((r) => [r.old_data, r.new_data].some((d) => d && ["display_name", "tin", "business_name"].some((k) => k in d && d[k] !== "[redacted]")));
  check("through the viewer, taxpayer names and TINs are redacted for admins", !view.error && (view.data ?? []).length > 0 && leaks.length === 0, JSON.stringify({ e: view.error?.message, leaks: leaks.length }));
  const mine = (await admin.from("audit_log").select("new_data").eq("table_name", "taxpayers").eq("record_id", A.taxpayerId).eq("action", "INSERT").single()).data;
  check("new audit entries no longer store names or TINs at all", mine && !("display_name" in mine.new_data) && !("tin" in mine.new_data));
  check("filters work (table and action)", ((await a1.client.rpc("audit_search", { p_table: "role_change_requests", p_action: "UPDATE", p_limit: 5 })).data ?? []).every((r) => r.table_name === "role_change_requests" && r.action === "UPDATE"));
  check("the DPO reads the audit table directly", ((await dpo.client.from("audit_log").select("seq").limit(1)).data ?? []).length === 1);
  check("taxpayers and officers cannot use the viewer", !!(await A.client.rpc("audit_search", {})).error && !!(await officer.client.rpc("audit_search", {})).error);
  const chain = await a1.client.rpc("verify_audit_chain");
  check("the verify-chain check passes", chain.data?.[0]?.ok === true && chain.data[0].checked > 0, JSON.stringify(chain.data));

  // 7. Admins provably cannot read taxpayer PII [FR-ADM-06, SR-16]
  const tables = ["taxpayers", "taxpayers_masked", "returns", "assessments", "payments", "tccs", "objections", "documents", "consents", "consent_events", "dsr_requests", "access_log", "notices"];
  const seen = {};
  for (const t of tables) seen[t] = ((await a1.client.from(t).select("*").limit(5)).data ?? []).length;
  check("every taxpayer table returns nothing to an admin", Object.values(seen).every((n) => n === 0), JSON.stringify(seen));
  check("admins cannot reveal, self-reveal or export PII (403)", (await callFn("reveal-pii", { taxpayerId: A.taxpayerId, fields: ["nin"], purpose: "Assessment review", caseRef: "X-123" }, a1.token)).status === 403
    && (await callFn("reveal-own-pii", { fields: ["nin"] }, a1.token)).status === 403 && (await callFn("export-my-data", { format: "json", code: "123456" }, a1.token)).status === 403);
  check("admins cannot read stored documents or exports", ((await a1.client.storage.from("taxpayer-documents").list(A.taxpayerId)).data ?? []).length === 0 && ((await a1.client.storage.from("data-exports").list(A.taxpayerId)).data ?? []).length === 0);
  check("anonymous users get nothing either", ((await anonClient().from("taxpayers_masked").select("id").limit(1)).data ?? []).length === 0);
} finally {
  for (let i = 0; i < enrolled.length; i += 2) await enrolled[i].auth.mfa.unenroll({ factorId: enrolled[i + 1] }).catch(() => {});
  await admin.from("security_settings").update({ value: 15, updated_by: null }).eq("key", "staff_idle_minutes");
  for (const id of temp.filter(Boolean)) {
    await admin.from("role_change_requests").delete().or(`target_user.eq.${id},requested_by.eq.${id},decided_by.eq.${id}`);
    await admin.auth.admin.deleteUser(id);
  }
  await sweepFilers();
}
check("temporary accounts are removed", ((await admin.from("profiles").select("id").in("id", temp.filter(Boolean))).data ?? []).length === 0);
finish();
