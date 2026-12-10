import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { approvalsSeed, listApprovals } from "./service";

export const approvalsKeys = {
  approvals: ["approvals", "approvals"] as const,
};

export const useApprovals = () => useQuery(mockQuery(approvalsKeys.approvals, approvalsSeed, listApprovals));
