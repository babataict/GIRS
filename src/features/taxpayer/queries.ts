import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { isAuthConfigured } from "@/lib/supabase";
import { getTaxpayerProfile, listTaxpayers, loadingProfile, taxpayersSeed, taxpayerSeed } from "./service";

export const taxpayerKeys = {
  taxpayerProfile: ["taxpayer", "taxpayerProfile"] as const,
  taxpayers: ["taxpayer", "taxpayers"] as const,
};

/**
 * Demo mode keeps the original synchronous mock. With Supabase configured the real profile is fetched
 * (initialDataUpdatedAt: 0 makes the placeholder immediately stale, so it refetches on mount).
 */
export const useTaxpayerProfile = () =>
  useQuery({
    queryKey: taxpayerKeys.taxpayerProfile,
    queryFn: getTaxpayerProfile,
    initialData: isAuthConfigured ? loadingProfile : taxpayerSeed,
    ...(isAuthConfigured ? { initialDataUpdatedAt: 0, staleTime: 30_000 } : { staleTime: Infinity }),
  });

export const useTaxpayers = () => useQuery(mockQuery(taxpayerKeys.taxpayers, taxpayersSeed, listTaxpayers));
