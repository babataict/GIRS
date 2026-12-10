import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { assessmentsSeed, listAssessments, deadlinesSeed, listDeadlines } from "./service";

export const assessmentsKeys = {
  assessments: ["assessments", "assessments"] as const,
  deadlines: ["assessments", "deadlines"] as const,
};

export const useAssessments = () => useQuery(mockQuery(assessmentsKeys.assessments, assessmentsSeed, listAssessments));
export const useDeadlines = () => useQuery(mockQuery(assessmentsKeys.deadlines, deadlinesSeed, listDeadlines));
