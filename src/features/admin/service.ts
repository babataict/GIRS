import { staffUsers, auditLogs, PERMISSIONS, ROLE_MATRIX } from "@/data/mock";

export type StaffUser = (typeof staffUsers)[number];
export type AuditLogEntry = (typeof auditLogs)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const staffUsersSeed = staffUsers;
export const listStaffUsers = async (): Promise<StaffUser[]> => staffUsers;
export const auditLogsSeed = auditLogs;
export const listAuditLogs = async (): Promise<AuditLogEntry[]> => auditLogs;

export { PERMISSIONS, ROLE_MATRIX };
