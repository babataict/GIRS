import { consents, type Consent, rightsRequests, accessLog } from "@/data/mock";

export type { Consent };
export type RightsRequest = (typeof rightsRequests)[number];
export type AccessLogEntry = (typeof accessLog)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const consentsSeed = consents;
export const listConsents = async (): Promise<Consent[]> => consents;
export const rightsRequestsSeed = rightsRequests;
export const listRightsRequests = async (): Promise<RightsRequest[]> => rightsRequests;
export const accessLogSeed = accessLog;
export const listAccessLog = async (): Promise<AccessLogEntry[]> => accessLog;
