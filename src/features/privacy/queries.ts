import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { consentsSeed, listConsents, rightsRequestsSeed, listRightsRequests, accessLogSeed, listAccessLog } from "./service";

export const privacyKeys = {
  consents: ["privacy", "consents"] as const,
  rightsRequests: ["privacy", "rightsRequests"] as const,
  accessLog: ["privacy", "accessLog"] as const,
};

export const useConsents = () => useQuery(mockQuery(privacyKeys.consents, consentsSeed, listConsents));
export const useRightsRequests = () => useQuery(mockQuery(privacyKeys.rightsRequests, rightsRequestsSeed, listRightsRequests));
export const useAccessLog = () => useQuery(mockQuery(privacyKeys.accessLog, accessLogSeed, listAccessLog));
