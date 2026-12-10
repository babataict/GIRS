// Creates one SYNTHETIC demo user per role in the linked Supabase project [Rule 10].
// Usage: npm run seed:demo   (reads .env.local; needs the service-role key, so run it locally only)
import { createClient } from "@supabase/supabase-js";

const url = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_USER_PASSWORD;

if (!url || !serviceKey || !password) {
  console.error("Set VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DEMO_USER_PASSWORD in .env.local");
  process.exit(1);
}
if (password.length < 10 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
  console.error("DEMO_USER_PASSWORD must be 10+ characters with upper case, lower case and a digit");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const USERS = [
  { email: "taxpayer@demo.girs.example", name: "Demo Taxpayer", role: "taxpayer", lgas: [] },
  { email: "agent@demo.girs.example", name: "Demo Business Agent", role: "business_agent", lgas: [] },
  { email: "officer@demo.girs.example", name: "Demo Tax Officer", role: "tax_officer", lgas: ["Gombe"] },
  { email: "officer2@demo.girs.example", name: "Demo Tax Officer Two", role: "tax_officer", lgas: ["Gombe", "Akko"] },
  { email: "dpo@demo.girs.example", name: "Demo DPO", role: "dpo", lgas: [] },
  { email: "admin@demo.girs.example", name: "Demo System Admin", role: "system_admin", lgas: [] },
  // A second administrator, so the four-eyes rule for role changes can be shown (Phase 9).
  { email: "admin2@demo.girs.example", name: "Demo System Admin Two", role: "system_admin", lgas: [] },
];

async function findUserId(email) {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
}

for (const u of USERS) {
  let id = await findUserId(u.email);
  if (id) {
    const { error } = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
    if (error) throw error;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: u.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: u.name },
    });
    if (error) throw error;
    id = data.user.id;
  }
  // The signup trigger gives everyone `taxpayer`; set the intended role and LGA scope.
  const { error: roleErr } = await admin.from("user_roles").upsert({ user_id: id, role: u.role });
  if (roleErr) throw roleErr;
  const { error: delErr } = await admin.from("staff_assignments").delete().eq("user_id", id);
  if (delErr) throw delErr;
  if (u.lgas.length) {
    const { error } = await admin.from("staff_assignments").insert(u.lgas.map((lga) => ({ user_id: id, lga })));
    if (error) throw error;
  }
  console.log(`${u.role.padEnd(15)} ${u.email}`);
}
console.log("Done. Staff users enrol an authenticator app on first sign-in.");
