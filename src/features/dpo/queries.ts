import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { dsrAdminSeed, listDsrRequests, breachesSeed, listBreaches, dpiasSeed, listDpias, retentionSeed, listRetentionSchedule, ropaSeed, listRopa } from "./service";

export const dpoKeys = {
  dsrRequests: ["dpo", "dsrRequests"] as const,
  breaches: ["dpo", "breaches"] as const,
  dpias: ["dpo", "dpias"] as const,
  retention: ["dpo", "retention"] as const,
  ropa: ["dpo", "ropa"] as const,
};

export const useDsrRequests = () => useQuery(mockQuery(dpoKeys.dsrRequests, dsrAdminSeed, listDsrRequests));
export const useBreaches = () => useQuery(mockQuery(dpoKeys.breaches, breachesSeed, listBreaches));
export const useDpias = () => useQuery(mockQuery(dpoKeys.dpias, dpiasSeed, listDpias));
export const useRetentionSchedule = () => useQuery(mockQuery(dpoKeys.retention, retentionSeed, listRetentionSchedule));
export const useRopa = () => useQuery(mockQuery(dpoKeys.ropa, ropaSeed, listRopa));
