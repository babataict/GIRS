import { useQuery } from "@tanstack/react-query";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

/** Current privacy notice version; stored with every consent (PR-08). Null in demo mode. */
export const useNoticeVersion = () =>
  useQuery({
    queryKey: ["registration", "notice-version"],
    enabled: isAuthConfigured,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("privacy_notice_versions").select("version").eq("is_current", true).single();
      if (error) throw error;
      return data.version;
    },
  });

type CatalogEntry = { purpose: string; basis: string; retention: string };
const parse = (d: string): CatalogEntry => {
  const get = (k: string) => d.match(new RegExp(`${k}=([^;]*)`))?.[1]?.trim() ?? "";
  return { purpose: get("purpose"), basis: get("basis"), retention: get("retention") };
};

/** "Why we need this" text from the data catalog, keyed by database column (e.g. nin_enc). */
export const useDataCatalog = () =>
  useQuery({
    queryKey: ["registration", "data-catalog"],
    enabled: isAuthConfigured,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("data_catalog").select("table_name, column_name, description").eq("table_name", "taxpayers");
      if (error) throw error;
      return Object.fromEntries(data.map((r) => [r.column_name, parse(r.description ?? "")])) as Record<string, CatalogEntry>;
    },
  });

export const whyText = (entry: CatalogEntry | undefined, fallback: string) =>
  entry?.purpose ? `${entry.purpose}. Lawful basis: ${entry.basis}. Kept: ${entry.retention}.` : fallback;
