import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { staffUsersSeed, listStaffUsers, auditLogsSeed, listAuditLogs } from "./service";

export const adminKeys = {
  staffUsers: ["admin", "staffUsers"] as const,
  auditLogs: ["admin", "auditLogs"] as const,
};

export const useStaffUsers = () => useQuery(mockQuery(adminKeys.staffUsers, staffUsersSeed, listStaffUsers));
export const useAuditLogs = () => useQuery(mockQuery(adminKeys.auditLogs, auditLogsSeed, listAuditLogs));
