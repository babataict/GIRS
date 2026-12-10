import { useQuery } from "@tanstack/react-query";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";
import type { NotificationKind } from "../../../supabase/functions/_shared/notify.ts";

export { KIND_LABEL, NOTIFICATION_KINDS, type NotificationKind } from "../../../supabase/functions/_shared/notify.ts";

export const useMyNotices = (enabled = true) =>
  useQuery({
    queryKey: ["notices", "mine"],
    enabled: isAuthConfigured && enabled,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("notices").select("id, kind, title, body, created_at, read_at").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
  });

/** Marks the given notices (or all) as read; only the caller's own notices can change. */
export const markNoticesRead = async (ids?: string[]) => {
  const { error } = await getSupabase().rpc("mark_notices_read", ids ? { p_ids: ids } : {});
  return !error;
};

export const useNotificationPreferences = () =>
  useQuery({
    queryKey: ["notices", "preferences"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("notification_preferences").select("email_enabled, email_muted_kinds").maybeSingle();
      if (error) throw error;
      return { emailEnabled: data?.email_enabled ?? true, muted: (data?.email_muted_kinds ?? []) as NotificationKind[] };
    },
  });

export const saveNotificationPreferences = async (emailEnabled: boolean, muted: NotificationKind[]) => {
  const { error } = await getSupabase().rpc("set_notification_preferences", { p_email_enabled: emailEnabled, p_muted: muted });
  return !error;
};
