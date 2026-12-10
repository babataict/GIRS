import { useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

export type StaffAccount = { id: string; name: string | null; email: string | null; role: string | null; lgas: string[]; status: string; last: string | null; mfa: boolean; isMe: boolean; adminRoleId: string | null; permissions: string[] | null };
export type AdminRole = { id: string; name: string; description: string | null; permissions: string[]; holders: number };
export type RoleRequest = {
  id: string; target_user: string; kind: "grant" | "reactivate"; requested_role: string | null; requested_lgas: string[]; previous_role: string | null; previous_lgas: string[] | null;
  requested_by: string; reason: string | null; created_at: string; targetName: string | null; requestedByName: string | null; mine: boolean;
};

/** Every admin write goes through `admin-users` (system admin with MFA; audited to the acting admin). */
export const adminAction = <T extends object = object>(action: string, payload: Record<string, unknown> = {}) => callFunction<T>("admin-users", { action, ...payload });

export const useStaffAccounts = () =>
  useQuery({
    queryKey: ["admin-real", "staff"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const r = await adminAction<{ staff: StaffAccount[]; requests: RoleRequest[]; roles: AdminRole[]; held: string[] }>("list");
      if (!r.ok) throw new Error(r.error);
      return r;
    },
  });

export const useSecuritySettings = () =>
  useQuery({
    queryKey: ["admin-real", "security"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const sb = getSupabase();
      const [s, m] = await Promise.all([sb.from("security_settings").select("key, value, min_value, max_value, description, updated_at").order("key"), sb.rpc("staff_mfa_summary")]);
      if (s.error) throw s.error;
      return { settings: s.data, mfa: m.data ?? [] };
    },
  });

export type AuditFilters = { table?: string | undefined; action?: string | undefined; actorRole?: string | undefined; from?: string | undefined; to?: string | undefined; record?: string | undefined; before?: number | undefined };
export const useAuditSearch = (f: AuditFilters) =>
  useQuery({
    queryKey: ["admin-real", "audit", f],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const args: Record<string, string | number> = { p_limit: 50 };
      if (f.table) args["p_table"] = f.table;
      if (f.action) args["p_action"] = f.action;
      if (f.actorRole) args["p_actor_role"] = f.actorRole;
      if (f.from) args["p_from"] = new Date(f.from).toISOString();
      if (f.to) args["p_to"] = new Date(new Date(f.to).getTime() + 86400e3).toISOString();
      if (f.record) args["p_record"] = f.record;
      if (f.before) args["p_before"] = f.before;
      const { data, error } = await getSupabase().rpc("audit_search", args);
      if (error) throw error;
      return data;
    },
  });

export const verifyAuditChain = async () => {
  const { data, error } = await getSupabase().rpc("verify_audit_chain");
  if (error || !data?.[0]) return null;
  return data[0];
};

const MESSAGES: Record<string, string> = {
  forbidden: "This needs the System Admin role with MFA.",
  self_change: "You cannot change your own account.",
  self_approval: "Another administrator must approve a request you raised.",
  not_staff: "Taxpayer accounts cannot be managed here.",
  last_admin: "This is the last active administrator.",
  request_pending: "This account already has a pending request.",
  email_in_use: "That email is already registered.",
  name_in_use: "A role with that name already exists.",
  role_in_use: "People still hold this role. Change their role first.",
  invalid_state: "This item has already moved on. Refresh and check.",
  network: "We could not reach the server. Check your connection.",
};
export const adminMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
