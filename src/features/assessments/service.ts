import { assessments, deadlines } from "@/data/mock";

export type Assessment = (typeof assessments)[number];
export type Deadline = (typeof deadlines)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const assessmentsSeed = assessments;
export const listAssessments = async (): Promise<Assessment[]> => assessments;
export const deadlinesSeed = deadlines;
export const listDeadlines = async (): Promise<Deadline[]> => deadlines;
