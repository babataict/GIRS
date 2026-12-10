import { approvals } from "@/data/mock";

export type Approval = (typeof approvals)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const approvalsSeed = approvals;
export const listApprovals = async (): Promise<Approval[]> => approvals;
