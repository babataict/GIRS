import { dsrAdmin, breaches, dpias, retention, ropa } from "@/data/mock";

export type DsrRequest = (typeof dsrAdmin)[number];
export type Breach = (typeof breaches)[number];
export type Dpia = (typeof dpias)[number];
export type RetentionRule = (typeof retention)[number];
export type ProcessingActivity = (typeof ropa)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const dsrAdminSeed = dsrAdmin;
export const listDsrRequests = async (): Promise<DsrRequest[]> => dsrAdmin;
export const breachesSeed = breaches;
export const listBreaches = async (): Promise<Breach[]> => breaches;
export const dpiasSeed = dpias;
export const listDpias = async (): Promise<Dpia[]> => dpias;
export const retentionSeed = retention;
export const listRetentionSchedule = async (): Promise<RetentionRule[]> => retention;
export const ropaSeed = ropa;
export const listRopa = async (): Promise<ProcessingActivity[]> => ropa;
