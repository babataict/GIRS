import { useQuery } from "@tanstack/react-query";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

export const useMyConsents = () =>
  useQuery({
    queryKey: ["privacy", "my-consents"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const sb = getSupabase();
      const [c, p] = await Promise.all([
        sb.from("consents").select("purpose, required, granted, given_at, withdrawn_at, notice_version"),
        sb.from("consent_purposes").select("key, label, sort_order").order("sort_order"),
      ]);
      if (c.error) throw c.error;
      if (p.error) throw p.error;
      const byKey = new Map(c.data.map((x) => [x.purpose, x]));
      return p.data.flatMap((cp) => { const x = byKey.get(cp.key); return x ? [{ ...x, label: cp.label }] : []; });
    },
  });

export const useConsentHistory = (enabled: boolean) =>
  useQuery({
    queryKey: ["privacy", "consent-history"],
    enabled: isAuthConfigured && enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("consent_events").select("id, purpose, granted, notice_version, created_at").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
  });

export const useMyDsrs = () =>
  useQuery({
    queryKey: ["privacy", "my-dsrs"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("dsr_requests").select("id, reference, request_type, status, submitted_at, due_at, completed_at, response_note").order("submitted_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

/** Role, purpose and date only: staff identities and field names are not readable by the data subject (PR-12). */
export const useMyAccessLog = () =>
  useQuery({
    queryKey: ["privacy", "my-access-log"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("access_log").select("id, actor_role, purpose, created_at").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
  });
